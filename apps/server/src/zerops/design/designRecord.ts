/**
 * What this Mate knows of one design beside its folder (SAVES-OPS.md §5b): the project commit the
 * folder was last brought to, with the ids of its elements; what the folder should hold, with
 * theirs; this Mate's own steps no save holds yet, each with the person whose hand it was; the
 * other Mates' live steps no save of theirs holds yet; the day's saved steps; the highest counter
 * seen. Written whole, before the folder, so a stop between the two is known at the next start.
 *
 * The folder is this Mate's own unsaved work only where this record says so. A record that names
 * what the folder should hold, and the folder held before, tells a write the folder never got from
 * a write somebody made on it since.
 */
import { DesignBy, DesignHolds, DesignOp } from "@t3tools/contracts";
import { designFileKind } from "@t3tools/shared/design/format";
import { holdsStep, type HoldsSaid, letGoStep } from "@t3tools/shared/design/holds";
import { type Id, type IdText, idsOf, keptAfter, type OpStep } from "@t3tools/shared/design/ops";
import { AFTER_MS, drawnOn, HOLDS_SAID_MS, stepFileKey } from "./designSteps.ts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

/** One step of one file: its seat and counter, and its ops (the wire's, `DesignOp`). */
const OpStepSchema = Schema.Struct({
  seat: Schema.String,
  clock: Schema.Number,
  file: Schema.String,
  ops: Schema.Array(DesignOp),
});

/**
 * A file as a text known here held it: its contents by git's name (null: none), its ids, and where
 * this Mate's fold put it down, the steps that text holds (`DesignFile.holds`).
 */
const Held = Schema.Struct({
  id: Schema.NullOr(Schema.String),
  ids: Schema.Array(Schema.String),
  holds: Schema.optionalKey(DesignHolds),
});
export type Held = typeof Held.Type;

/** A step of this Mate's own; `by`: the person whose hand it was here, absent for its agent's. */
/** `conversation`: its agent's, whose writing it was; absent for a person's or one not known. */
const Mine = Schema.Struct({
  step: OpStepSchema,
  by: Schema.optionalKey(DesignBy),
  conversation: Schema.optionalKey(Schema.String),
  /**
   * The make of this Mate's own whose page the step was taken on here, where it was one: what a
   * page named apart takes along (`namedApart`). Absent: not known, the order says it.
   */
  on: Schema.optionalKey(Schema.Struct({ seat: Schema.String, clock: Schema.Number })),
  /** When it was taken here; absent in a record from before it. */
  at: Schema.optionalKey(Schema.Number),
});
export type Mine = typeof Mine.Type;

/** Another Mate's live step: when it came, the run it came from, whose hand it was. */
const Theirs = Schema.Struct({
  step: OpStepSchema,
  at: Schema.Number,
  from: Schema.String,
  by: DesignBy,
});
export type Theirs = typeof Theirs.Type;

/** A saved step, with when it was taken in and whose hand it was where that is known. */
const Logged = Schema.Struct({
  step: OpStepSchema,
  at: Schema.Number,
  by: Schema.optionalKey(DesignBy),
  conversation: Schema.optionalKey(Schema.String),
  /** Known, and laid on no page again: a later save's page stands without it (`withSave`). */
  aside: Schema.optionalKey(Schema.Literal(true)),
});
export type Logged = typeof Logged.Type;

/** The saved steps a page is put together with, those set aside left out. */
export const laidOf = (log: ReadonlyArray<Logged>): ReadonlyArray<OpStep> =>
  log.flatMap(({ step, aside }) => (aside === true ? [] : [step]));

/** The log with `more` after it: a step is logged once, by its stamp and file. */
export const withLogged = (
  log: ReadonlyArray<Logged>,
  more: ReadonlyArray<Logged>,
): ReadonlyArray<Logged> => {
  const known = new Set(log.map(({ step }) => stepFileKey(step)));
  const fresh = more.filter(({ step }) => !known.has(stepFileKey(step)));
  return fresh.length === 0 ? log : [...log, ...fresh];
};

/** A file as the folder held it from version `at` of the design on. */
const Version = Schema.Struct({
  at: Schema.Number,
  id: Schema.NullOr(Schema.String),
  ids: Schema.Array(Schema.String),
  /** The record's step counter then: this Mate's steps up to it stand in it. */
  clock: Schema.optionalKey(Schema.Number),
  /** The steps it held, where the folder entry it was had them (`Held.holds`). */
  holds: Schema.optionalKey(DesignHolds),
});

/**
 * What this Mate's agents may have read of the design: `at` counts the changes of what its folder
 * holds; `from`, its agents' readings while their conversation's turn goes on: keyed by the
 * conversation alone, a reading of any file from where its first call that could write began; keyed
 * by the conversation, a file (`""`: any, a call that named the design but no file of it) and the
 * version a call that named it began at (`readKey`), that call's reading, at the version it ended:
 * every such call of the turn, the first and the newest seven kept; `files`, each file's versions
 * since the earliest reading or an open call's start.
 */
const Reads = Schema.Struct({
  at: Schema.Number,
  from: Schema.Record(Schema.String, Schema.Number),
  files: Schema.Record(Schema.String, Schema.Array(Version)),
  /**
   * Pages named apart while somebody may have read them, by the name they had: where each went and
   * the version it went at (`drawnOn`). A whole write of the old name from a reading that ended
   * before belongs to the page where it went.
   */
  moved: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Array(Schema.Struct({ to: Schema.String, told: Schema.Number })),
    ),
  ),
  /**
   * What each conversation's agent was last shown of a page (`designLooks`), by the conversation and
   * the file (`""`: every page): the record's counter its newest look at it in part, and whole, began
   * at; a page it took and wrote back in one call is a look in part. `ended`: its newest
   * `WHOLE_ENDS_KEPT` whole looks by an agent its driver told apart (`AgentCall.agent`), the counter
   * each began at, when it ended (its driver's stamp) and the agent.
   */
  looks: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Struct({
        part: Schema.Number,
        whole: Schema.Number,
        ended: Schema.optionalKey(
          Schema.Array(Schema.Tuple([Schema.Number, Schema.Number, Schema.String])),
        ),
      }),
    ),
  ),
});
export type Reads = typeof Reads.Type;

/**
 * A conversation's own copy of the design, where its agent draws (`<home>/.drawing/<conversation>/design/<name>`):
 * `files`, its text files as this Mate last put them in or took them from it; `read`, each page as
 * the conversation last knew it whole (it wrote it, or was shown it whole); `at`, the record's
 * counter at the last put-in, after which nothing of anybody else's is in it; `coming`, during a
 * put-in, what goes in: a stop between the record and the files finds one or the other there.
 */
const DesignCopy = Schema.Struct({
  files: Schema.Record(Schema.String, Held),
  read: Schema.Record(Schema.String, Held),
  at: Schema.Number,
  coming: Schema.optionalKey(Schema.Record(Schema.String, Held)),
});
export type DesignCopy = typeof DesignCopy.Type;

export const DesignRecord = Schema.Struct({
  /** The project commit the folder was last brought to; null: the project holds no such design. */
  brought: Schema.NullOr(Schema.String),
  /** The files of `brought`, with their ids. */
  project: Schema.Record(Schema.String, Held),
  /** What the folder should hold, by file. */
  folder: Schema.Record(Schema.String, Held),
  /** What the folder held before the last write this record announced, by file written. */
  before: Schema.Record(Schema.String, Held),
  mine: Schema.Array(Mine),
  theirs: Schema.Array(Theirs),
  log: Schema.Array(Logged),
  /** Always empty; a server from before 2026-12-27 does not read a record without it. */
  gone: Schema.Struct({}),
  /** The highest step counter seen in the design. */
  clock: Schema.Number,
  /** Absent in a record from before it: nobody's reading known. */
  reads: Schema.optionalKey(Reads),
  /**
   * What this Mate told of the design's losses (`lossKey` and the like), and when: kept while
   * its while lasts (`AFTER_MS`) or its op waits unsaved here. Absent: nothing told yet.
   */
  told: Schema.optionalKey(Schema.Record(Schema.String, Schema.Number)),
  /**
   * The others' live steps this Mate let go, past their while with no save of their Mate's
   * (`putTogether`'s `dropped`), and when: every told text of their file names them let go
   * (`DesignHolds`) while `HOLDS_SAID_MS` lasts, after a restart too. Absent: none.
   */
  dropped: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        step: Schema.Struct({ seat: Schema.String, clock: Schema.Number, file: Schema.String }),
        at: Schema.Number,
      }),
    ),
  ),
  /** Each conversation's own copy, by the conversation; absent: none. */
  copies: Schema.optionalKey(Schema.Record(Schema.String, DesignCopy)),
});
export type DesignRecord = typeof DesignRecord.Type;

const RecordJson = Schema.fromJsonString(DesignRecord);
const readRecord = Schema.decodeUnknownEffect(RecordJson);
const writeRecord = Schema.encodeEffect(RecordJson);
const LogJson = Schema.fromJsonString(Schema.Array(Logged));
const readLog = Schema.decodeUnknownEffect(LogJson);
const writeLog = Schema.encodeEffect(LogJson);

/** How long a saved step is kept: undo and the order of values look back over the day. */
const LOG_KEPT_MS = 24 * 60 * 60_000;

export const EMPTY_RECORD: DesignRecord = {
  brought: null,
  project: {},
  folder: {},
  before: {},
  mine: [],
  theirs: [],
  log: [],
  gone: {},
  clock: 0,
};

/**
 * What was told, as the record keeps it: each key of `told` with when it was first told
 * (`before`, else `now`), while its while lasts or the op it names waits unsaved in `mine` (every
 * fold finds a lost op again until a save holds it).
 */
export const toldNow = (
  told: ReadonlySet<string>,
  before: Readonly<Record<string, number>>,
  mine: ReadonlyArray<Mine>,
  now: number,
): Record<string, number> => {
  const waiting = new Set(mine.map(({ step }) => stepFileKey(step)));
  const kept: Record<string, number> = {};
  for (const key of told) {
    const at = before[key] ?? now;
    if (now - at <= AFTER_MS || waiting.has(key.split("\n").slice(0, 3).join("\n"))) kept[key] = at;
  }
  return kept;
};

/**
 * The record `after` as a write would leave it, with every step that would vanish kept where it
 * was: a step leaves this Mate's own (`mine`) or the others' live ones (`theirs`) only into the
 * log (a save the record holds took it), under another file (a page named apart), or let go on
 * purpose (`letGo`: the others' steps past their while, a design taken away). Whatever writer
 * would drop one, nothing is lost by it, and `vanished` names it to be said aloud.
 */
export const stepsKept = (
  before: DesignRecord,
  after: DesignRecord,
  letGo: ReadonlySet<string>,
): {
  readonly record: DesignRecord;
  readonly vanished: ReadonlyArray<{ readonly step: string; readonly from: "mine" | "theirs" }>;
} => {
  const stamp = (step: { readonly seat: string; readonly clock: number }) =>
    `${step.seat}:${String(step.clock)}`;
  // Asked only of the steps `before` holds unsaved: keys made only for steps of their counters.
  const asked = new Set([...before.mine, ...before.theirs].map(({ step }) => step.clock));
  const keys = (
    list: ReadonlyArray<{ readonly step: Mine["step"] }>,
    key: (step: Mine["step"]) => string,
  ) => list.flatMap(({ step }) => (asked.has(step.clock) ? [key(step)] : []));
  const kept = new Set([
    ...keys(after.mine, stepFileKey),
    ...keys(after.theirs, stepFileKey),
    ...keys(after.log, stepFileKey),
  ]);
  const live = new Set([...keys(after.mine, stamp), ...keys(after.theirs, stamp)]);
  const stays = (step: Mine["step"]) =>
    kept.has(stepFileKey(step)) || live.has(stamp(step)) || letGo.has(stepFileKey(step));
  const mine = before.mine.filter(({ step }) => !stays(step));
  const theirs = before.theirs.filter(({ step }) => !stays(step));
  if (mine.length === 0 && theirs.length === 0) return { record: after, vanished: [] };
  return {
    record: { ...after, mine: [...after.mine, ...mine], theirs: [...after.theirs, ...theirs] },
    vanished: [
      ...mine.map(({ step }) => ({ step: stepFileKey(step), from: "mine" as const })),
      ...theirs.map(({ step }) => ({ step: stepFileKey(step), from: "theirs" as const })),
    ],
  };
};

/**
 * The steps let go as the record keeps them (`DesignRecord.dropped`): those `letGo` takes out of
 * `before` now that `after` holds nowhere (another's past its while; when the design is taken
 * away, every step it had, its own, heard and saved), those `also` names (what the save that took
 * the design away carries), and those let go before while `HOLDS_SAID_MS` lasts.
 */
export const droppedNow = (
  before: DesignRecord,
  after: DesignRecord,
  letGo: ReadonlySet<string>,
  now: number,
  also: ReadonlyArray<OpStep> = [],
): NonNullable<DesignRecord["dropped"]> => {
  const stays = new Set(
    [...after.mine, ...after.theirs, ...after.log].map(({ step }) => stepFileKey(step)),
  );
  const kept = (before.dropped ?? []).filter(
    ({ step, at }) => at + HOLDS_SAID_MS > now && !stays.has(stepFileKey(step)),
  );
  const named = new Set(kept.map(({ step }) => stepFileKey(step)));
  const fresh = [
    ...[...before.mine, ...before.theirs, ...before.log].flatMap(({ step }) =>
      letGo.has(stepFileKey(step)) ? [step] : [],
    ),
    ...also,
  ].flatMap((step) => {
    const key = stepFileKey(step);
    if (stays.has(key) || named.has(key)) return [];
    named.add(key);
    return [{ step: { seat: step.seat, clock: step.clock, file: step.file }, at: now }];
  });
  return [...kept, ...fresh];
};

/**
 * The record with the saved steps older than a day left out, per file a beginning of its story in
 * the order, never a hole (`keptAfter`): a step taken in late but early in the order holds that
 * file's later ones at most a day more, a step not saved yet until it is saved.
 */
export const prunedLog = (record: DesignRecord, now: number): DesignRecord =>
  record.log.every(({ at }) => at + LOG_KEPT_MS > now)
    ? record
    : {
        ...record,
        log: [
          ...keptAfter(
            record.log,
            now - LOG_KEPT_MS,
            [...record.mine, ...record.theirs].map(({ step }) => step),
          ),
        ],
      };

const NO_READS: Reads = { at: 0, from: {}, files: {} };

/** The key in `from` of a call's reading of one file: its conversation, the file, where it began. */
const readKey = (conversation: string, file: string, start: number) =>
  `${conversation}\n${file}\n${String(start)}`;

/** A reading: the versions an agent may have read, from where its call began to where it ended. */
interface Reading {
  readonly start: number;
  readonly end: number;
}

/** Each reading of `file`: every reading of that file, and of any file (`""`, or a key of the conversation alone). */
const readingsOf = (reads: Reads, file: string): ReadonlyArray<Reading> =>
  Object.entries(reads.from).flatMap(([key, end]) => {
    const [, of = "", start] = key.split("\n");
    return of === file || of === ""
      ? [{ start: start === undefined ? end : Number(start), end }]
      : [];
  });

export const readsOf = (record: DesignRecord): Reads => record.reads ?? NO_READS;

/**
 * Most versions of a file kept for an agent's write to be made on: each one a reading began or
 * ended at always, then the newest. A drag is one change and typing one a pause: about a minute of
 * drawing while an agent works.
 */
const VERSIONS_KEPT = 16;
/**
 * Most readings of one file kept by one conversation: its first and its newest; and of all
 * conversations together, the earliest ended going first. A reading outlives its turn, as the
 * agent's memory of the page does: a later turn's whole write from what it read is made on it. A
 * long turn reads a page a hundred times; a whole write from a copy older than the newest seven and
 * newer than the first is read against those that stand.
 */
const READINGS_KEPT = 8;

/** The readings that stand: of each file (and of any, `""`), the newest READINGS_KEPT by their end. */
const fewestReadings = (from: Reads["from"]): Reads["from"] => {
  const byFile = new Map<string, Array<string>>();
  for (const key of Object.keys(from)) {
    const of = key.split("\n")[1] ?? "";
    byFile.set(of, [...(byFile.get(of) ?? []), key]);
  }
  const kept = { ...from };
  for (const keys of byFile.values())
    for (const key of keys
      .toSorted((a, b) => from[a]! - from[b]!)
      .slice(0, Math.max(0, keys.length - READINGS_KEPT)))
      delete kept[key];
  return kept;
};

/** The readings of `file` with the open calls' starts (`open`), each read until now. */
const allReadings = (reads: Reads, file: string, open: ReadonlyArray<number>) => [
  ...readingsOf(reads, file),
  ...open.map((start) => ({ start, end: Infinity })),
];

/** Each file's versions from the earliest of the readings and `open` (the open calls' starts) on. */
const sinceStart = (all: Reads, open: ReadonlyArray<number>): Reads => {
  const from = fewestReadings(all.from);
  // A renaming only a reading begun before it can need.
  const starts = [
    ...Object.entries(from).map(([key, end]) => Number(key.split("\n")[2] ?? end)),
    ...open,
  ];
  const moved = Object.fromEntries(
    Object.entries(all.moved ?? {}).flatMap(([was, list]) => {
      const kept = list.filter(({ told }) => starts.some((start) => start < told));
      return kept.length === 0 ? [] : [[was, kept] as const];
    }),
  );
  const reads: Reads = {
    at: all.at,
    from,
    files: all.files,
    ...(Object.keys(moved).length === 0 ? {} : { moved }),
    ...(all.looks === undefined ? {} : { looks: all.looks }),
  };
  if (Object.keys(reads.from).length === 0 && open.length === 0) return { ...reads, files: {} };
  const files: Record<string, ReadonlyArray<typeof Version.Type>> = {};
  for (const [file, versions] of Object.entries(reads.files)) {
    const readings = allReadings(reads, file, open);
    if (readings.length === 0) continue;
    const start = Math.min(...readings.map((one) => one.start));
    const since = versions.slice(
      Math.max(
        0,
        versions.findLastIndex(({ at }) => at <= start),
      ),
    );
    // What stood when each reading began and ended is what its writing is made on: never dropped.
    const read = new Set(
      readings.flatMap(({ start: from, end }) =>
        [from, end].map((one) =>
          Math.max(
            0,
            since.findLastIndex(({ at }) => at <= one),
          ),
        ),
      ),
    );
    const newest = since.length - Math.max(1, VERSIONS_KEPT - read.size);
    files[file] = since.filter((_, at) => read.has(at) || at >= newest);
  }
  return { ...reads, files };
};

/**
 * The reads once the folder went from `before` to `after`: a change counts, and while anybody may
 * be reading, each changed file's new version is kept. A conversation of `opening` whose reading
 * no version holds yet began before this change.
 */
export const readsAfter = (input: {
  readonly reads: Reads;
  readonly before: Readonly<Record<string, Held>>;
  readonly after: Readonly<Record<string, Held>>;
  readonly opening: Iterable<string>;
  readonly open: ReadonlyArray<number>;
  /** The record's step counter before and after. */
  readonly clocks?: readonly [number, number];
  /** Pages named apart by this change: by the name each had, the name it went to. */
  readonly renamed?: ReadonlyMap<string, string>;
}): Reads => {
  const { reads, before, after, renamed = new Map<string, string>() } = input;
  const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (file) => (before[file]?.id ?? null) !== (after[file]?.id ?? null),
  );
  if (changed.length === 0 && renamed.size === 0) return reads;
  const from = { ...reads.from };
  for (const conversation of input.opening) from[conversation] ??= reads.at;
  const at = reads.at + 1;
  const files = { ...reads.files };
  const version = (held: Held | undefined, then: number, clock: number | undefined) => ({
    at: then,
    id: held?.id ?? null,
    ids: held?.ids ?? [],
    ...(clock === undefined ? {} : { clock }),
    ...(held?.holds === undefined ? {} : { holds: held.holds }),
  });
  for (const file of changed) {
    const versions = [...(files[file] ?? [])];
    if (versions.length === 0 || versions.at(-1)!.id !== (before[file]?.id ?? null))
      versions.push(version(before[file], reads.at, input.clocks?.[0]));
    versions.push(version(after[file], at, input.clocks?.[1]));
    files[file] = versions;
  }
  const moved: Record<string, ReadonlyArray<{ to: string; told: number }>> = {
    ...reads.moved,
  };
  for (const [was, to] of renamed) moved[was] = [...(moved[was] ?? []), { to, told: at }];
  return sinceStart(
    { at, from, files, moved, ...(reads.looks === undefined ? {} : { looks: reads.looks }) },
    input.open,
  );
};

/** What a call named of one design: the files by their paths in it, and whether it named the design but no file of it. */
export interface NamedFiles {
  readonly files: ReadonlyArray<string>;
  readonly any: boolean;
}

/**
 * A conversation's call that began at version `at` read the design, and ends now: each file it
 * named is read from there to now, beside its conversation's other readings of it; where it named
 * the design but no file of it (`any`: a listing, a glob, a script), every file is.
 */
export const readFrom = (
  reads: Reads,
  conversation: string,
  at: number,
  named: NamedFiles,
  open: ReadonlyArray<number>,
): Reads => {
  const from = { ...reads.from };
  for (const file of [...named.files, ...(named.any ? [""] : [])]) {
    from[readKey(conversation, file, at)] = reads.at;
    const kept = Object.keys(from)
      .filter((key) => key.startsWith(`${conversation}\n${file}\n`))
      .toSorted((a, b) => Number(a.split("\n")[2]) - Number(b.split("\n")[2]));
    for (const key of kept.slice(1, Math.max(1, kept.length - READINGS_KEPT + 1))) delete from[key];
  }
  return sinceStart({ ...reads, from }, open);
};

/**
 * The readings a write of a page by the conversations `writers` may have been made on: theirs
 * alone, in whichever turn (their bare keys included: they began writing then); another
 * conversation's reading says nothing of what this one saw. Writers not known (null, none): every
 * reading.
 */
export const readsFor = (reads: Reads, writers: ReadonlySet<string> | null): Reads =>
  writers === null || writers.size === 0
    ? reads
    : {
        ...reads,
        from: Object.fromEntries(
          Object.entries(reads.from).filter(([key]) => writers.has(key.split("\n")[0]!)),
        ),
      };

/**
 * The record's counter when a writer was last shown `file`, in part and whole (`Reads.looks`): its
 * own conversation's looks only; a name in a script that writes, or its own earlier write, shows
 * nothing. Of several conversations that may have written it, the least any was shown. Nobody to
 * name: nothing, -1.
 */
export const lastSaw = (
  reads: Reads,
  writers: ReadonlySet<string>,
  file: string,
): { readonly part: number; readonly whole: number } => {
  const of = (writer: string, strength: "part" | "whole") =>
    Math.max(
      -1,
      reads.looks?.[`${writer}\n${file}`]?.[strength] ?? -1,
      reads.looks?.[`${writer}\n`]?.[strength] ?? -1,
    );
  const least = (strength: "part" | "whole") =>
    writers.size === 0 ? -1 : Math.min(...[...writers].map((writer) => of(writer, strength)));
  return { part: least("part"), whole: least("whole") };
};

/**
 * The page `file` this Mate's agent took away during the work that began at `began` (a clearing
 * generator's rm), where that is the last removal of it: its step and the page as it stood before.
 * None where she took it away herself, another Mate did, or the removal came before the ask.
 */
export const clearedInWork = (
  record: Pick<DesignRecord, "log" | "mine">,
  file: string,
  me: string,
  began: number,
):
  | {
      readonly step: { readonly seat: string; readonly clock: number };
      readonly was: string;
      readonly ids: ReadonlyArray<string>;
    }
  | undefined => {
  const [last] = [
    ...record.log,
    // Not saved yet: made since the last save, so within the work where its ask is known.
    ...record.mine.map((one) => ({ ...one, at: Number.POSITIVE_INFINITY })),
  ]
    .filter(({ step }) => step.file === file && step.ops.some((op) => op.op === "drop"))
    .toSorted((a, b) => b.step.clock - a.step.clock);
  if (last === undefined || last.by?.kind === "person" || last.step.seat !== me || last.at < began)
    return undefined;
  const drop = last.step.ops.find((op) => op.op === "drop");
  return drop?.op === "drop"
    ? {
        step: { seat: last.step.seat, clock: last.step.clock },
        was: drop.was,
        ids: drop.ids ?? [],
      }
    : undefined;
};

/**
 * The record's counter of the newest whole look at `file` by agent `agent` of conversation
 * `writer` that ended before `time` (`Reads.looks`): a write of that agent's that began then was
 * made on nothing older than the version it was shown. None: -1.
 */
export const shownWholeBefore = (
  reads: Reads,
  writer: string,
  agent: string,
  file: string,
  time: number,
): number =>
  Math.max(
    -1,
    ...[`${writer}\n${file}`, `${writer}\n`].flatMap((key) =>
      (reads.looks?.[key]?.ended ?? []).flatMap(([clock, ended, by]) =>
        by === agent && ended < time ? [clock] : [],
      ),
    ),
  );

/** How many conversations' looks at pages a record keeps: the newest. */
const LOOKS_KEPT = 64;
/** How many whole looks at a page a conversation's look keeps with when each ended: the newest. */
const WHOLE_ENDS_KEPT = 4;

/**
 * Reads with a call's looks kept (`designLooks`): each at `clock`, the record's counter when the
 * call began, never lowered; the newest `LOOKS_KEPT` kept, an older one forgotten as never shown.
 */
export const withLooks = (
  reads: Reads,
  conversation: string,
  clock: number,
  shown: { readonly whole: ReadonlyArray<string>; readonly part: ReadonlyArray<string> },
  /** When the call ended, as its driver stamped it: none, a whole look of no known end. */
  ended?: number,
  /** Which of the conversation's agents looked (`AgentCall.agent`); none: not told. */
  agent?: string,
): Reads => {
  const looks: Record<string, NonNullable<Reads["looks"]>[string]> = { ...reads.looks };
  for (const file of new Set([...shown.part, ...shown.whole])) {
    const key = `${conversation}\n${file}`;
    const was = looks[key] ?? { part: -1, whole: -1 };
    const whole = shown.whole.includes(file);
    const ends =
      whole && ended !== undefined && agent !== undefined
        ? [...(was.ended ?? []), [clock, ended, agent] as const].slice(-WHOLE_ENDS_KEPT)
        : was.ended;
    looks[key] = {
      part: Math.max(was.part, clock),
      whole: whole ? Math.max(was.whole, clock) : was.whole,
      ...(ends === undefined ? {} : { ended: ends }),
    };
  }
  const newest = Object.entries(looks)
    .toSorted(([, a], [, b]) => b.part - a.part)
    .slice(0, LOOKS_KEPT);
  return { ...reads, looks: Object.fromEntries(newest) };
};

/**
 * The page an agent's whole write of `file` belongs to: where the page it read went when it was
 * named apart after its latest reading of `file` ended (`drawnOn`); never read, or read after the
 * renaming: the page the name has now.
 */
export const writtenOn = (reads: Reads, file: string): string => {
  const ends = readingsOf(reads, file).map(({ end }) => end);
  const until = ends.length === 0 ? undefined : Math.max(...ends);
  return drawnOn(file, until, new Map(Object.entries(reads.moved ?? {}))).at(-1)!;
};

/**
 * Every element of a file any reading saw: in the versions it began and ended at (`open`: the open
 * calls' starts). None known: undefined.
 */
export const readSeen = (
  reads: Reads,
  file: string,
  open: ReadonlyArray<number>,
): ReadonlySet<string> | undefined => {
  const versions = reads.files[file] ?? [];
  const readings = allReadings(reads, file, open);
  if (versions.length === 0 || readings.length === 0) return undefined;
  return new Set(
    readings.flatMap(({ start, end }) =>
      [start, Math.min(end, reads.at)].flatMap(
        (one) => versions.findLast(({ at }) => at <= one)?.ids ?? versions[0]!.ids,
      ),
    ),
  );
};

/** A version an agent's write may have been made on, held from version `at` of the design on. */
export interface ReadVersion extends Held {
  readonly at: number;
  readonly clock: number | undefined;
}

/**
 * The versions of a file an agent's write may have been made on, oldest first: each the folder held
 * while one of its readings ran, or since an open call began (`open`), and the page as it stands (a
 * write whose call was never told, or told late, edits it in place). None: no version since is
 * known, the folder's is the one.
 */
export const readVersions = (
  reads: Reads,
  file: string,
  open: ReadonlyArray<number>,
  /** The counter of the writer's own last step on the file: the page it left is one it knows. */
  wrote?: number,
): ReadonlyArray<ReadVersion> => {
  const versions = reads.files[file] ?? [];
  const readings = allReadings(reads, file, open);
  const left =
    wrote === undefined
      ? -1
      : versions.findIndex(({ clock }) => clock !== undefined && clock >= wrote);
  return versions.flatMap(({ id, ids, clock, at, holds }, place) => {
    // Held from its own change (the first: from before any kept) until the next.
    const from = place === 0 ? -Infinity : at;
    const until = versions[place + 1]?.at ?? Infinity;
    const during = ({ start, end }: Reading) => from <= end && until > start;
    return until === Infinity || place === left || readings.some(during)
      ? [
          {
            id,
            ids,
            at,
            clock,
            ...(holds === undefined ? {} : { holds }),
          },
        ]
      : [];
  });
};

/**
 * Whether an agent's write of a page that stands nowhere here (`gone`) makes it anew: one of its
 * possible calls began after it went: nothing changed in the design since it began (`undefined`),
 * the file did not change since (no version of it kept from its start, which a call that can write
 * keeps), or the versions kept say no page stood at its start. One that began while the page
 * stood wrote what it saw. Where no call of it is known (it ended naming no design before the folder
 * said it changed, or it was never told), the page was gone here when it wrote: made anew, never a
 * change of the page that went, which the deletion would take too.
 */
export const writesAnew = (
  reads: Reads,
  file: string,
  gone: boolean,
  starts: ReadonlyArray<number | undefined>,
): boolean => {
  const versions = reads.files[file] ?? [];
  const unchanged = versions.length === 0;
  return (
    gone &&
    (starts.length === 0 ||
      starts.some(
        (start) =>
          start === undefined ||
          unchanged ||
          (versions.findLast(({ at }) => at <= start) ?? versions[0])?.id === null,
      ))
  );
};

/** What one file of the folder is to the record. */
export type FolderFile =
  /** What the record says. */
  | { readonly _tag: "same" }
  /** What it held before a write the record announced: that write never came, it is made again. */
  | { readonly _tag: "unwritten"; readonly held: Held }
  /**
   * Written since by somebody: a step on what it held then, which is what the record says, or
   * where the record announced a write, possibly what it held before it.
   */
  | { readonly _tag: "written"; readonly on: ReadonlyArray<Held> };

/**
 * Whether an agent's write left `file`, a page or part the record holds with elements (`held`),
 * with no element in it: an empty file, a newline, a head without a body. A script that opened it
 * for writing and died, or is still between its open and its write; never a wish.
 */
export const unfinishedWrite = (file: string, text: string, held: Held | undefined): boolean =>
  ["screen", "part"].includes(designFileKind(file)) &&
  held !== undefined &&
  held.id !== null &&
  held.ids.length > 0 &&
  idsOf(text, "written").size === 0;

/** What one file of the folder, holding `now` (git's name of its contents; null: none), is to the record. */
export const folderFile = (record: DesignRecord, file: string, now: string | null): FolderFile => {
  const expected = record.folder[file] ?? { id: null, ids: [] };
  const before = record.before[file];
  if (now === expected.id) return { _tag: "same" };
  if (before !== undefined && now === before.id) return { _tag: "unwritten", held: expected };
  return { _tag: "written", on: before === undefined ? [expected] : [expected, before] };
};

/**
 * A write the record announces, whole once begun: it lands, or the record takes it back
 * (`takeBack`). Cut between the two, the folder's old text would read as somebody's newer write
 * and take the person's steps out again.
 */
export const announcedWrite = <E, R, E2, R2>(
  announced: Effect.Effect<boolean, E, R>,
  takeBack: Effect.Effect<void, E2, R2>,
): Effect.Effect<boolean, E | E2, R | R2> =>
  Effect.uninterruptible(
    Effect.gen(function* () {
      const end = yield* Effect.exit(announced);
      if (Exit.isSuccess(end) && end.value) return true;
      yield* takeBack;
      return yield* end;
    }),
  );

/**
 * A design seen here first (no record; the project holds it), its record brought to the project:
 * each file the folder has (`there`) is taken to hold the project's text, so what differs is this
 * Mate's own work. A file it lacks was never put down here: its absence is no removal.
 */
export const firstSight = (
  record: DesignRecord,
  there: (file: string) => boolean,
): DesignRecord => ({
  ...record,
  folder: Object.fromEntries(Object.entries(record.project).filter(([file]) => there(file))),
});

/** Each file the folder or the record names, by what it is to the record. */
export const folderFiles = (
  record: DesignRecord,
  folder: ReadonlyMap<string, string>,
): ReadonlyMap<string, FolderFile> =>
  new Map(
    [...new Set([...folder.keys(), ...Object.keys(record.folder)])].map(
      (file) => [file, folderFile(record, file, folder.get(file) ?? null)] as const,
    ),
  );

/** A design's record as read at the start: none kept yet, or one this Mate cannot read. */
export type ReadRecord =
  | { readonly _tag: "record"; readonly record: DesignRecord }
  /** Never recorded here, while records were kept: the design is new to this Mate. */
  | { readonly _tag: "none" }
  /** Records were lost, or never kept by this version: whose the folder's work is, nobody knows. */
  | { readonly _tag: "unknown" };

/** Where this Mate keeps its records of designs: one file each, written whole. */
export const makeDesignRecords = Effect.fn("makeDesignRecords")(function* (state: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folder = path.join(state, "design-records");
  /** Kept before this start: absent, every record of an earlier version or a lost one is unknown. */
  let kept = yield* fs.exists(folder);
  const fileOf = (name: string) => path.join(folder, `${encodeURIComponent(name)}.json`);
  /**
   * The saved steps of the day, apart: they change only at a save or as one ages out. An encoded
   * name holds no "+", so no design's record has this file's name.
   */
  const logOf = (name: string) => path.join(folder, `${encodeURIComponent(name)}+log.json`);
  const said = new Map<string, string>();
  /** The log each design's files hold, as the record last written or read had it. */
  const saidLog = new Map<string, ReadonlyArray<Logged>>();
  const swap = (file: string, text: string) =>
    Effect.gen(function* () {
      yield* fs.makeDirectory(folder, { recursive: true });
      yield* fs.writeFileString(`${file}.new`, text);
      yield* fs.rename(`${file}.new`, file);
    });
  // A version from before 2026-12-27 kept the steps of "shop" where the record of a design named
  // "shop.log" stands. What reads as steps goes to its own file, joined to any already there (that
  // version ran again since); what reads as a record stays.
  const there = kept ? yield* fs.readDirectory(folder) : [];
  for (const file of there.filter((each) => each.endsWith(".log.json"))) {
    const from = path.join(folder, file);
    const to = path.join(folder, file.replace(/\.log\.json$/u, "+log.json"));
    const logAt = (at: string) =>
      fs
        .readFileString(at)
        .pipe(Effect.flatMap(readLog), Effect.option, Effect.map(Option.getOrNull));
    yield* Effect.gen(function* () {
      const log = yield* logAt(from);
      if (log === null) return;
      yield* swap(to, yield* Effect.orDie(writeLog(withLogged((yield* logAt(to)) ?? [], log))));
      yield* fs.remove(from);
    }).pipe(
      Effect.ignoreCause({
        log: "Warn",
        message: "a design's saved steps stay for the next start",
      }),
    );
  }
  return {
    read: (name: string): Effect.Effect<ReadRecord> =>
      Effect.gen(function* () {
        const text = yield* fs.readFileString(fileOf(name)).pipe(Effect.option);
        if (Option.isNone(text))
          // Its saved steps without it: it was kept, and lost. Not to be told: lost too.
          return yield* fs.exists(logOf(name)).pipe(
            Effect.match({
              onFailure: () => ({ _tag: "unknown" as const }),
              onSuccess: (steps) =>
                kept && !steps ? { _tag: "none" as const } : { _tag: "unknown" as const },
            }),
          );
        const record = yield* readRecord(text.value).pipe(Effect.option);
        if (Option.isNone(record)) return { _tag: "unknown" as const };
        said.set(name, text.value);
        // A record of one file holds its log; one of two, beside it. A stop between the two
        // writes leaves the log one save ahead: a step the rest still holds unsaved is not in it.
        const logText = yield* fs.readFileString(logOf(name)).pipe(Effect.option);
        const own = Option.isNone(logText)
          ? Option.some(record.value.log)
          : yield* readLog(logText.value).pipe(Effect.option);
        if (Option.isNone(own)) return { _tag: "unknown" as const };
        const unsaved = new Set(
          [...record.value.mine, ...record.value.theirs].map(({ step }) => stepFileKey(step)),
        );
        const log = own.value.filter(({ step }) => !unsaved.has(stepFileKey(step)));
        // A record of one file: its log is written apart at its next write, before the rest drops it.
        if (Option.isSome(logText)) saidLog.set(name, log);
        // An earlier version's store of what folds took away, read through: written again empty.
        return { _tag: "record" as const, record: { ...record.value, log, gone: {} } };
      }),
    /**
     * Written as two files, each swapped in and only when it changed: the log first, then the
     * rest, which says what is saved. A stop between them leaves the log ahead, never behind.
     */
    write: (name: string, record: DesignRecord) =>
      Effect.gen(function* () {
        // A first record with nothing saved puts down no log: alone it would read as a lost record.
        if (saidLog.get(name) !== record.log && (saidLog.has(name) || record.log.length > 0)) {
          yield* swap(logOf(name), yield* Effect.orDie(writeLog(record.log)));
          saidLog.set(name, record.log);
        }
        const text = yield* Effect.orDie(writeRecord({ ...record, log: [] }));
        if (said.get(name) === text) return;
        yield* swap(fileOf(name), text);
        said.set(name, text);
        // Kept from now on: a design never recorded since is new to this Mate, not lost.
        kept = true;
      }),
    remove: (name: string) =>
      Effect.gen(function* () {
        said.delete(name);
        saidLog.delete(name);
        // The record last: its steps left alone would read as a design whose record was lost.
        yield* fs.remove(logOf(name), { force: true });
        yield* fs.remove(fileOf(name), { force: true });
      }),
  };
});
export type DesignRecords = Effect.Success<ReturnType<typeof makeDesignRecords>>;

/** A file's ids as the ops module takes them. */
export const idMapOf = (ids: ReadonlyArray<Id>): ReadonlyMap<number, Id> =>
  new Map(ids.map((id, at) => [at, id] as const));
export const idListOf = (ids: ReadonlyMap<number, Id>): ReadonlyArray<Id> =>
  [...ids].toSorted(([a], [b]) => a - b).map(([, id]) => id);

/** Whether a page's elements are the same ones, in the same order. */
export const sameIds = (a: ReadonlyArray<Id> | undefined, b: ReadonlyArray<Id>): boolean =>
  a?.length === b.length && b.every((id, at) => a[at] === id);

/** The files whose text stands while their elements are others: a page made again as it was. */
export const sameTextOtherIds = (
  before: Readonly<Record<string, Held>>,
  after: Readonly<Record<string, Held>>,
): ReadonlySet<string> =>
  new Set(
    Object.entries(after).flatMap(([file, { id, ids }]) => {
      const was = before[file];
      return id !== null && was?.id === id && !sameIds(was.ids, ids) ? [file] : [];
    }),
  );

/**
 * The files whose text stands while their holds name a step they did not name before, held or let
 * go: told to every canvas again, for a canvas folds a heard step until a text of its Mate names it
 * (a step taken with a save that changed no byte of the file is named only so).
 */
export const sameTextNamed = (
  before: Readonly<Record<string, Held>>,
  after: Readonly<Record<string, Held>>,
): ReadonlySet<string> =>
  new Set(
    Object.entries(after).flatMap(([file, { id, holds }]) => {
      const was = before[file];
      return id !== null && was?.id === id && namesMore(holds ?? [], was.holds ?? []) ? [file] : [];
    }),
  );

/** Whether `said` names a step, held or let go, that `was` does not name so. */
const namesMore = (said: HoldsSaid, was: HoldsSaid): boolean =>
  said.some(([seat, held, letGo]) =>
    (
      [
        [held, holdsStep],
        [letGo, letGoStep],
      ] as const
    ).some(
      ([runs, named]) =>
        runs !== undefined &&
        runs
          .split(",")
          .filter((run) => run !== "")
          .some((run) => {
            const [from = 0, end = from] = run.split("-").map(Number);
            for (let clock = from; clock <= end; clock += 1)
              if (!named(was, seat, clock)) return true;
            return false;
          }),
    ),
  );

/**
 * The ids a save says, whole, so whoever reads it knows each element so: of every page and part it
 * changes, and of each whose elements are others than the project's though its text stands.
 */
export const idsToSay = (
  saved: ReadonlyMap<string, IdText>,
  changed: ReadonlyArray<string>,
  project: Readonly<Record<string, { readonly ids: ReadonlyArray<Id> }>>,
): Readonly<Record<string, ReadonlyArray<Id>>> =>
  Object.fromEntries(
    [...saved].flatMap(([file, it]) => {
      const ids = idListOf(it.ids);
      return !["screen", "part"].includes(designFileKind(file)) ||
        (!changed.includes(file) && sameIds(project[file]?.ids, ids))
        ? []
        : [[file, ids] as const];
    }),
  );
