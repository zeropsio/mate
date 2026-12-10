import * as DateTime from "effect/DateTime";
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
  /** Written always, empty or not: zcp puts previews to sleep only while the key is there. */
  wake: Schema.Array(Schema.Struct({ delivery: Schema.String, number: Schema.Number })),
  /**
   * Whether a run works in the Mate now (on and not waiting on its person) and when that last
   * changed (RFC 3339 UTC), written from the first write on unless the Mate's runs could not be
   * read. zcp puts dev pools to sleep only while the key is there, and wakes them when it turns true
   * or its time moves while true.
   */
  turn: Schema.optionalKey(Schema.Struct({ running: Schema.Boolean, at: Schema.String })),
});
type MateStateDocument = typeof MateStateDocument.Type;

const encodeDocument = Schema.encodeEffect(Schema.fromJsonString(MateStateDocument));

/** How many delivered ids each list names: the latest; zcp reads what they name from HQ. */
const IDS_NAMED = 32;

/** `ids` with `id` the latest, named once, capped to the latest `IDS_NAMED`. */
const named = (ids: ReadonlyArray<string>, id: string) =>
  [...ids.filter((held) => held !== id), id].slice(-IDS_NAMED);

/**
 * Whether a run works in the Mate now and when that last changed in epoch milliseconds, as the
 * engine's `MateTurn` dates it.
 */
type Turn = { readonly running: boolean; readonly at: number };

/** The file's `turn`: the engine's milliseconds as RFC 3339 UTC. */
const turnOf = ({ running, at }: Turn) => ({
  running,
  at: DateTime.formatIso(DateTime.makeUnsafe(at)),
});

/** A wake HQ delivered: its delivery and the change whose previews or dev copies it wakes. */
export type MateWake = MateStateDocument["wake"][number];

/** Why the Mate is not linked now that a link ended, was refused, or could not be dialled. */
export type MateLinkEnd =
  | "closed"
  | "key_refused"
  | "key_unresolved"
  | "no_public_origin"
  | "no_key";

export interface MateStateFile {
  /** HQ opened the link (its `welcome`). */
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
  /**
   * HQ delivered a wake of a change's previews or its Draft's dev copies; whether the file now
   * names it.
   */
  readonly wake: (wake: MateWake) => Effect.Effect<boolean>;
  /** Whether a run works in the Mate now and when that last changed, as the engine dates it. */
  readonly turn: (turn: Turn) => Effect.Effect<void>;
}

/**
 * How the Mate's link stands, the Preview builds, merges, ended changes, closed previews and
 * wakes HQ delivered, and whether a turn works, in the one file zcp reads (zcp `docs/spec-mate.md`
 * §2.8): `{link, reason?, builds, merged, ended, closed, wake, turn}`, replaced whole in one rename,
 * so zcp never reads half of one. zcp asks HQ when a list names an id it did not ask on; a link's
 * opening or end changes only `link` and `reason`, and a turn only `turn`, so neither wakes a read.
 * The file is replaced only when its contents move. A start writes `not-linked`, `starting` and the
 * turn it is made with; the scope's end writes `stopped`.
 */
export const makeMateStateFile = (at: string, firstTurn: Turn | undefined) =>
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
    let wake: ReadonlyArray<MateWake> = [];
    let turn = firstTurn === undefined ? undefined : turnOf(firstTurn);
    let written: string | undefined;

    /** Replaces the file with what it names now unless it names that already; whether it does. */
    const write = Effect.gen(function* () {
      const json = yield* encodeDocument({
        ...link,
        builds,
        merged,
        ended,
        closed,
        wake,
        ...(turn === undefined ? {} : { turn }),
      });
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
      wake: (delivered) =>
        replace(() => {
          wake = [
            ...wake.filter(({ delivery }) => delivery !== delivered.delivery),
            delivered,
          ].slice(-IDS_NAMED);
        }),
      turn: (next) =>
        replace(() => {
          turn = turnOf(next);
        }).pipe(Effect.asVoid),
    } satisfies MateStateFile;
  });
