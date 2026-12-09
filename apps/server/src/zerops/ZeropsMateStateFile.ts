import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import { writeFileStringAtomically } from "../atomicWrite.ts";

const MateStateDocument = Schema.Struct({
  link: Schema.Literals(["linked", "not-linked"]),
  reason: Schema.optionalKey(Schema.String),
  builds: Schema.Array(Schema.String),
  merged: Schema.Array(Schema.String),
  ended: Schema.Array(Schema.String),
  closed: Schema.Array(Schema.String),
});
type MateStateDocument = typeof MateStateDocument.Type;

const encodeDocument = Schema.encodeEffect(Schema.fromJsonString(MateStateDocument));

/** How many delivered ids each list names: the latest; zcp reads what they name from HQ. */
const IDS_NAMED = 32;

/** `ids` with `id` the latest, named once, capped to the latest `IDS_NAMED`. */
const named = (ids: ReadonlyArray<string>, id: string) =>
  [...ids.filter((held) => held !== id), id].slice(-IDS_NAMED);

/** Why the Mate is not linked now that a link ended, was refused, or could not be dialled. */
export type MateLinkEnd =
  | "closed"
  | "key_refused"
  | "key_unresolved"
  | "no_public_origin"
  | "no_key";

export interface MateStateFile {
  /** HQ opened the link (its `welcome`, or a `state`). */
  readonly linked: Effect.Effect<void>;
  readonly notLinked: (reason: MateLinkEnd) => Effect.Effect<void>;
  /** HQ delivered the Preview build `id`; whether the file now names it. */
  readonly build: (id: string) => Effect.Effect<boolean>;
  /** HQ delivered a merge as `delivery`; whether the file now names it. */
  readonly merged: (delivery: string) => Effect.Effect<boolean>;
  /** HQ delivered a change leaving `open` as `delivery`; whether the file now names it. */
  readonly ended: (delivery: string) => Effect.Effect<boolean>;
  /** HQ delivered a change's previews stopping as `delivery`; whether the file now names it. */
  readonly closed: (delivery: string) => Effect.Effect<boolean>;
}

/**
 * How the Mate's link stands and the Preview builds, merges, ended changes and closed previews HQ
 * delivered, in the one file zcp reads (zcp `docs/spec-mate.md` §2.8): `{link, reason?, builds,
 * merged, ended, closed}`, replaced whole in one rename, so zcp never reads half of one. zcp asks HQ
 * when a list names an id it did not ask on; a link's opening or end changes only `link` and
 * `reason`, so it wakes no read. The
 * file is replaced only when its contents move. A start writes `not-linked`, `starting`; the
 * scope's end writes `stopped`.
 */
export const makeMateStateFile = (at: string) =>
  Effect.gen(function* () {
    const writes = yield* Semaphore.make(1);
    const fileServices = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
    let link: Pick<MateStateDocument, "link" | "reason"> = {
      link: "not-linked",
      reason: "starting",
    };
    let builds: ReadonlyArray<string> = [];
    let merged: ReadonlyArray<string> = [];
    let ended: ReadonlyArray<string> = [];
    let closed: ReadonlyArray<string> = [];
    let written: string | undefined;

    /** Replaces the file with what it names now unless it names that already; whether it does. */
    const write = Effect.gen(function* () {
      const json = yield* encodeDocument({ ...link, builds, merged, ended, closed });
      if (json === written) return true;
      yield* writeFileStringAtomically({
        filePath: at,
        contents: json,
        replaceSymlink: true,
      }).pipe(Effect.provideContext(fileServices));
      written = json;
      return true;
    }).pipe(
      Effect.catch((error) =>
        Effect.logWarning("zerops mate state file: write failed", { reason: error._tag }).pipe(
          Effect.as(false),
        ),
      ),
    );
    // A superseded link's write finishes before the next one starts.
    const replace = (change: () => void) =>
      writes.withPermits(1)(Effect.uninterruptible(Effect.suspend(() => (change(), write))));

    yield* replace(() => {});
    yield* Effect.addFinalizer(() =>
      replace(() => {
        link = { link: "not-linked", reason: "stopped" };
      }),
    );

    return {
      linked: replace(() => {
        link = { link: "linked" };
      }).pipe(Effect.asVoid),
      notLinked: (reason) =>
        replace(() => {
          link = { link: "not-linked", reason };
        }).pipe(Effect.asVoid),
      build: (id) =>
        replace(() => {
          builds = named(builds, id);
        }),
      merged: (delivery) =>
        replace(() => {
          merged = named(merged, delivery);
        }),
      ended: (delivery) =>
        replace(() => {
          ended = named(ended, delivery);
        }),
      closed: (delivery) =>
        replace(() => {
          closed = named(closed, delivery);
        }),
    } satisfies MateStateFile;
  });
