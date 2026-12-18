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
  wake: Schema.Array(
    Schema.Struct({
      delivery: Schema.String,
      number: Schema.Number,
      /** The Draft's dev copies (`draft`) or the previews; absent the previews, as before it. */
      copy: Schema.optionalKey(Schema.Literals(["preview", "draft"])),
    }),
  ),
  /**
   * Every delivery the lists above name, with the value HQ delivered it with, in the order they
   * arrived: zcp acts on each value in this order and reads nothing from HQ for it.
   */
  deliveries: Schema.Array(
    Schema.Union([
      Schema.Struct({ delivery: Schema.String, type: Schema.Literal("build"), id: Schema.String }),
      Schema.Struct({
        delivery: Schema.String,
        type: Schema.Literal("merged"),
        repo: Schema.String,
        sha: Schema.String,
        stageHead: Schema.optionalKey(Schema.NullOr(Schema.String)),
      }),
      Schema.Struct({
        delivery: Schema.String,
        type: Schema.Literal("stage"),
        repo: Schema.String,
        stageHead: Schema.NullOr(Schema.String),
      }),
      Schema.Struct({
        delivery: Schema.String,
        type: Schema.Literal("change-ended"),
        number: Schema.Number,
        state: Schema.String,
      }),
      Schema.Struct({
        delivery: Schema.String,
        type: Schema.Literal("preview-closed"),
        number: Schema.Number,
        version: Schema.Number,
      }),
      Schema.Struct({
        delivery: Schema.String,
        type: Schema.Literal("wake"),
        number: Schema.Number,
        previews: Schema.optionalKey(Schema.String),
        branch: Schema.optionalKey(Schema.String),
        copy: Schema.optionalKey(Schema.Literals(["preview", "draft"])),
      }),
    ]),
  ),
  /**
   * Whether a run works in the Mate now (on and not waiting on its person) and when that last
   * changed (RFC 3339 UTC), written from the first write on unless the Mate's runs could not be
   * read. zcp puts dev pools to sleep only while the key is there, and wakes them when it turns true
   * or its time moves while true.
   */
  turn: Schema.optionalKey(Schema.Struct({ running: Schema.Boolean, at: Schema.String })),
  /**
   * The Chief value the server holds from its link: the project of the Chief this Mate answers to,
   * `null` for none; written once the server holds one, kept or heard. `zcp serve` reads it at start
   * and asks HQ only while the file carries none.
   */
  chief: Schema.optionalKey(Schema.NullOr(Schema.Struct({ projectId: Schema.String }))),
});
type MateStateDocument = typeof MateStateDocument.Type;

const encodeDocument = Schema.encodeEffect(Schema.fromJsonString(MateStateDocument));

/** How many delivered ids each list names: the latest; zcp reads what they name from HQ. */
const IDS_NAMED = 32;

/** How many deliveries `deliveries` carries: the latest, a list for every kind together. */
const DELIVERIES_CARRIED = 64;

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

/** The file's `chief` for HQ's Chief value: its project, or `null` for none. */
const chiefOf = (projectId: string | null) => (projectId === null ? null : { projectId });

/** A delivery HQ sent, with the value zcp acts on. */
export type MateDelivery = MateStateDocument["deliveries"][number];

/** A wake HQ delivered: its delivery, its change, and that change's previews and branch HQ read with it. */
export type MateWake = Omit<Extract<MateDelivery, { type: "wake" }>, "type">;

/**
 * `deliveries` with `delivered` the latest, unless it carries that delivery already: a delivery
 * told again keeps its place, so a late repeat never moves an older value past a newer one.
 */
const carried = (deliveries: ReadonlyArray<MateDelivery>, delivered: MateDelivery) =>
  deliveries.some(({ delivery }) => delivery === delivered.delivery)
    ? deliveries
    : [...deliveries, delivered].slice(-DELIVERIES_CARRIED);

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
  readonly build: (build: {
    readonly id: string;
    readonly delivery: string;
  }) => Effect.Effect<boolean>;
  /** HQ delivered that `main` of `repo` moved to `sha`; whether the file now names it. */
  readonly merged: (merged: {
    readonly delivery: string;
    readonly repo: string;
    readonly sha: string;
    readonly stageHead?: string | null;
  }) => Effect.Effect<boolean>;
  /**
   * HQ delivered the commit the Mate's main's preview of `repo` runs now (a person held, followed
   * or updated it); whether the file now carries it.
   */
  readonly stage: (stage: {
    readonly delivery: string;
    readonly repo: string;
    readonly stageHead: string | null;
  }) => Effect.Effect<boolean>;
  /** HQ delivered change #`number` leaving `open` as `state`; whether the file now names it. */
  readonly ended: (ended: {
    readonly delivery: string;
    readonly number: number;
    readonly state: string;
  }) => Effect.Effect<boolean>;
  /** HQ delivered the previews of change #`number`'s `version` stopping; whether the file now names it. */
  readonly closed: (closed: {
    readonly delivery: string;
    readonly number: number;
    readonly version: number;
  }) => Effect.Effect<boolean>;
  /**
   * HQ delivered a wake of a change's previews or its Draft's dev copies; whether the file now
   * names it.
   */
  readonly wake: (wake: MateWake) => Effect.Effect<boolean>;
  /**
   * Whether a run or a crew's work on a copy works in the Mate now and when that last changed, as
   * the engine dates it.
   */
  readonly turn: (turn: Turn) => Effect.Effect<void>;
  /** HQ's Chief value now: the project of the Chief this Mate answers to, `null` for none. */
  readonly chief: (projectId: string | null) => Effect.Effect<void>;
}

/**
 * How the Mate's link stands, the Preview builds, merges, ended changes, closed previews and
 * wakes HQ delivered, and whether a turn works, in the one file zcp reads (zcp `docs/spec-mate.md`
 * §2.8): `{link, reason?, builds, merged, ended, closed, wake, deliveries, turn}`, replaced whole in
 * one rename, so zcp never reads half of one. `deliveries` carries each delivery's value, which zcp
 * acts on without a read; the id lists stay for a zcp that asks HQ when a list names an id it did
 * not ask on; a link's
 * opening or end changes only `link` and `reason`, a turn only `turn` and a Chief only `chief`, so none
 * of them wakes a read.
 * The file is replaced only when its contents move. A start writes `not-linked`, `starting` and the
 * turn it is made with, and the Chief value the server kept from an earlier link (`undefined`: it
 * holds none, and the file names none until HQ sends one); the scope's end writes `stopped`.
 */
export const makeMateStateFile = (
  at: string,
  firstTurn: Turn | undefined,
  keptChief: string | null | undefined = undefined,
) =>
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
    let wake: MateStateDocument["wake"] = [];
    let deliveries: ReadonlyArray<MateDelivery> = [];
    let turn = firstTurn === undefined ? undefined : turnOf(firstTurn);
    let chief = keptChief === undefined ? undefined : chiefOf(keptChief);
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
        deliveries,
        ...(turn === undefined ? {} : { turn }),
        ...(chief === undefined ? {} : { chief }),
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
      build: (build) =>
        replace(() => {
          builds = named(builds, build.id);
          deliveries = carried(deliveries, { type: "build", ...build });
        }),
      merged: (delivered) =>
        replace(() => {
          merged = named(merged, delivered.delivery);
          deliveries = carried(deliveries, { type: "merged", ...delivered });
        }),
      stage: (delivered) =>
        replace(() => {
          deliveries = carried(deliveries, { type: "stage", ...delivered });
        }),
      ended: (delivered) =>
        replace(() => {
          ended = named(ended, delivered.delivery);
          deliveries = carried(deliveries, { type: "change-ended", ...delivered });
        }),
      closed: (delivered) =>
        replace(() => {
          closed = named(closed, delivered.delivery);
          deliveries = carried(deliveries, { type: "preview-closed", ...delivered });
        }),
      wake: (delivered) =>
        replace(() => {
          wake = [
            ...wake.filter(({ delivery }) => delivery !== delivered.delivery),
            {
              delivery: delivered.delivery,
              number: delivered.number,
              ...(delivered.copy === undefined ? {} : { copy: delivered.copy }),
            },
          ].slice(-IDS_NAMED);
          deliveries = carried(deliveries, { type: "wake", ...delivered });
        }),
      turn: (next) =>
        replace(() => {
          turn = turnOf(next);
        }).pipe(Effect.asVoid),
      chief: (projectId) =>
        replace(() => {
          chief = chiefOf(projectId);
        }).pipe(Effect.asVoid),
    } satisfies MateStateFile;
  });
