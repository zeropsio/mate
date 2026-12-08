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
});
type MateStateDocument = typeof MateStateDocument.Type;

const encodeDocument = Schema.encodeEffect(Schema.fromJsonString(MateStateDocument));

/** How many delivered build ids the file names: the latest; zcp reads the builds from HQ. */
const BUILDS_NAMED = 32;

/** Why the Mate is not linked now that a link ended, was refused, or could not be dialled. */
export type MateLinkEnd =
  | "closed"
  | "key_refused"
  | "key_unresolved"
  | "no_public_origin"
  | "no_key";

export interface MateStateFile {
  /** HQ opened the link (its `welcome`, or a `state`): replaced even when nothing in it changed. */
  readonly linked: Effect.Effect<void>;
  readonly notLinked: (reason: MateLinkEnd) => Effect.Effect<void>;
  /** HQ delivered the Preview build `id`; whether the file now names it. */
  readonly build: (id: string) => Effect.Effect<boolean>;
  /** HQ delivered a merge: the file replaced as it stands; whether it was. */
  readonly wake: Effect.Effect<boolean>;
}

/**
 * How the Mate's link stands and the Preview builds HQ delivered, in the one file zcp reads
 * (zcp `docs/spec-mate.md` §2.8): `{link, reason?, builds}`, replaced whole in one rename, so zcp
 * never reads half of one. zcp reads nothing in it: each replacement wakes it to ask HQ, so the
 * link's opening, each build HQ delivers and each merge replace it even when its contents stay.
 * Only a dial loop retrying with the same reason replaces nothing. A start writes `not-linked`,
 * `starting`; the scope's end writes `stopped`.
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
    let written: string | undefined;

    /** Replaces the file with the link and builds as they stand; whether it was. */
    const write = (always: boolean) =>
      Effect.gen(function* () {
        const json = yield* encodeDocument({ ...link, builds });
        if (!always && json === written) return true;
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
    const replace = <A>(effect: Effect.Effect<A>) =>
      writes.withPermits(1)(Effect.uninterruptible(effect));

    yield* replace(write(true));
    yield* Effect.addFinalizer(() =>
      replace(
        Effect.suspend(() => {
          link = { link: "not-linked", reason: "stopped" };
          return write(false);
        }),
      ),
    );

    return {
      linked: replace(
        Effect.suspend(() => {
          link = { link: "linked" };
          return write(true);
        }),
      ).pipe(Effect.asVoid),
      notLinked: (reason) =>
        replace(
          Effect.suspend(() => {
            link = { link: "not-linked", reason };
            return write(false);
          }),
        ).pipe(Effect.asVoid),
      build: (id) =>
        replace(
          Effect.suspend(() => {
            builds = [...builds.filter((named) => named !== id), id].slice(-BUILDS_NAMED);
            return write(true);
          }),
        ),
      wake: replace(Effect.suspend(() => write(true))),
    } satisfies MateStateFile;
  });
