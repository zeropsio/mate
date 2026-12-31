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
import { DesignBy, DesignHolds, DesignOp, DesignUnread } from "@t3tools/contracts";
import { designFileKind } from "@t3tools/shared/design/format";
import type { HoldsSaid } from "@t3tools/shared/design/holds";
import { type Id, type IdText, idsOf, keptAfter, type OpStep } from "@t3tools/shared/design/ops";
import { AFTER_MS, carriedUnder, HOLDS_SAID_MS, stepFileKey } from "./designSteps.ts";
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
  /** An agent's step that said the page anew: what the page it was made on held (`saysAnew`). */
  saw: Schema.optionalKey(DesignHolds),
  /** An agent's write of a page its conversation never read: who asked its turn. */
  unread: Schema.optionalKey(DesignUnread),
  /** An agent's write over another agent's thing: what its page held, for telling only. */
  heard: Schema.optionalKey(DesignHolds),
});

/**
 * Whether a step of this Mate's own can be written down as its record holds steps: the one check
 * at the door its steps enter by (`admits`), so no reader of the record meets one that cannot.
 */
export const stepWhole: (step: unknown) => boolean = Schema.is(OpStepSchema);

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

/**
 * A conversation's own copy of the design, where its agent draws (`<home>/.drawing/<conversation>/design/<name>`):
 * `files`, its text files as this Mate last put them in or took them from it; `read`, each page as
 * the conversation last knew it whole (it wrote it, or was shown it whole); `readAt`, of a page it
 * was shown whole, the record's counter at the put-in that page came with: a person's step after it
 * is one the conversation never saw, whatever was put in since (a put-in is no look, nor is its own
 * write); `at`, the record's
 * counter at the last put-in, after which nothing of anybody else's is in it; `named`, when it was
 * last put in (its conversation's words named it, or its turn ended), what a copy long unused goes
 * by; `coming`, during a put-in, what goes in: a stop between the record and the files finds one or
 * the other there.
 */
const DesignCopy = Schema.Struct({
  files: Schema.Record(Schema.String, Held),
  read: Schema.Record(Schema.String, Held),
  readAt: Schema.Record(Schema.String, Schema.Number),
  at: Schema.Number,
  named: Schema.Number,
  coming: Schema.optionalKey(Schema.Record(Schema.String, Held)),
  /**
   * The page each name of the copy means (`pageKeyOf`): the one its conversation last saw whole or
   * wrote under it, wherever that page is called now; a put-in is no look. Once its words name the
   * page's new name, the new name means it. Absent: none yet.
   */
  pages: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  /**
   * The things (ids) each page held as the copy was made: its conversation looked at them for
   * taking them away (`wishOf`), as at nothing a later put-in brings.
   */
  madeWith: Schema.optionalKey(Schema.Record(Schema.String, Schema.Array(Schema.String))),
  /**
   * The pages a put-in brought after the copy was made: one its conversation never read or wrote
   * under its name (`pages`) is none it writes on; what it writes there is a page of its own.
   */
  given: Schema.optionalKey(Schema.Array(Schema.String)),
  /**
   * Its files that are no text it put into the design itself, by the contents it put: one the
   * design holds otherwise at a later put-in was replaced by another's, said once.
   */
  took: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  /**
   * Its pages a put-in moved aside for a writer of its conversation that held them open, each as
   * it was then: what such an aside holds otherwise after a stop is that writer's write.
   */
  asides: Schema.optionalKey(Schema.Record(Schema.String, Held)),
  /**
   * Pages where what it wrote did not go in, by the page (`pageKeyOf`), until its next words say
   * it (`keptLines`): whose stood, as it is told them, and whether a write or a removal was kept.
   */
  kept: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Struct({
        who: Schema.Array(Schema.String),
        cut: Schema.Boolean,
        removal: Schema.Boolean,
        /** It left the page empty; a put-in brought the design's page into its copy again. */
        emptied: Schema.optionalKey(Schema.Boolean),
        /** Its page said anew gave way to a later one said anew, by these. */
        replaced: Schema.optionalKey(Schema.Array(Schema.String)),
        /** Its page was changed by these, its elements left standing, by a write never read. */
        changed: Schema.optionalKey(Schema.Array(Schema.String)),
        /** Its write changed what these agents changed after it read the page. */
        over: Schema.optionalKey(Schema.Array(Schema.String)),
        /** Its write made a step that could not be kept: not taken, the design's page stands. */
        untaken: Schema.optionalKey(Schema.Boolean),
        /** What of its own steps does not stand, and why (`AgentLoss`). */
        lost: Schema.optionalKey(
          Schema.Array(
            Schema.Struct({
              how: Schema.Literals(["deleted", "took back", "changed", "place"]),
              who: Schema.NullOr(Schema.String),
              kind: Schema.String,
              words: Schema.String,
              into: Schema.optionalKey(Schema.Literal(true)),
              on: Schema.String,
            }),
          ),
        ),
        /** A page it made that another deleted, renamed or wrote anew since: the last (`MadeGone`). */
        made: Schema.optionalKey(
          Schema.Struct({
            how: Schema.Literals(["deleted", "renamed", "replaced"]),
            by: Schema.String,
            page: Schema.String,
            to: Schema.optionalKey(Schema.String),
            history: Schema.Boolean,
            /** It renamed the page to this name, not made it. */
            named: Schema.optionalKey(Schema.Literal(true)),
          }),
        ),
        /**
         * A web page it saved (`savedWebPage`): not a page of the design, left in its copy (`why`
         * null); or its write of a page of the design not taken for what it names (`why`).
         */
        web: Schema.optionalKey(
          Schema.Struct({
            page: Schema.String,
            why: Schema.NullOr(Schema.String),
            /** Saved in the design's folder, not in its copy. */
            folder: Schema.optionalKey(Schema.Literal(true)),
          }),
        ),
        /** It wrote a page another had taken away since it came into its copy (`WroteGone`). */
        wroteGone: Schema.optionalKey(
          Schema.Struct({
            by: Schema.String,
            page: Schema.String,
            to: Schema.optionalKey(Schema.String),
            stands: Schema.Boolean,
          }),
        ),
        /** A page it had changed that another took away since (`GoneWith`). */
        goneWith: Schema.optionalKey(
          Schema.Struct({
            by: Schema.String,
            page: Schema.String,
            how: Schema.Literals(["added to", "changed"]),
            /** Moved on to this name, not taken away: its changes stand there. */
            to: Schema.optionalKey(Schema.String),
          }),
        ),
        /** A page it took away or moved, made again at that name by another (`Remade`). */
        remade: Schema.optionalKey(
          Schema.Struct({
            by: Schema.String,
            page: Schema.String,
            to: Schema.optionalKey(Schema.String),
          }),
        ),
      }),
    ),
  ),
});
export type DesignCopy = typeof DesignCopy.Type;

/**
 * A copy's record with `change`: a field set to undefined goes, every other one stays as it was, so
 * no writer of it forgets a field another keeps there.
 */
export const copyWith = (
  was: Partial<DesignCopy>,
  change: { readonly [K in keyof DesignCopy]?: DesignCopy[K] | undefined },
): DesignCopy =>
  Object.fromEntries(
    Object.entries({ ...was, ...change }).filter(([, value]) => value !== undefined),
  ) as DesignCopy;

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
  // A heard step a save logged under the name its page has now (`carriedUnder`).
  const logged = carriedUnder(
    before.theirs.map(({ step }) => step),
    after.log.map(({ step }) => step),
  );
  const stays = (step: Mine["step"]) =>
    kept.has(stepFileKey(step)) ||
    live.has(stamp(step)) ||
    letGo.has(stepFileKey(step)) ||
    logged(step);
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
  // Nothing let go before, now or by the save: nothing to keep or name.
  if ((before.dropped ?? []).length === 0 && letGo.size === 0 && also.length === 0) return [];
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

/** What a call named of one design: the files by their paths in it, and whether it named the design but no file of it. */
export interface NamedFiles {
  readonly files: ReadonlyArray<string>;
  readonly any: boolean;
}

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
 * What makes a page a web page saved from elsewhere, never a page of a design: its head names
 * another site (a script or a stylesheet from another address, a canonical or base address, or a
 * page's sharing tags), which no page of a design holds; its fonts and scripts are the design's
 * own. What it names, as said to its agent; null for none. Read in the head alone: a page's words
 * may say anything.
 */
export const savedWebPage = (text: string): string | null => {
  const head = text.slice(
    0,
    text.search(/<body[\s>]/iu) < 0 ? text.length : text.search(/<body[\s>]/iu),
  );
  const away = /=\s*["']?(?:https?:)?\/\//iu;
  const tags = (name: string) => head.match(new RegExp(`<${name}\\b[^>]*>`, "giu")) ?? [];
  if (
    tags("script").some(
      (tag) => /\bsrc\s*=/iu.test(tag) && away.test(tag.replace(/^[^]*?\bsrc/iu, "src")),
    )
  )
    return "a script from elsewhere";
  const links = tags("link");
  if (
    links.some(
      (tag) =>
        /\brel\s*=\s*["']?[^"'>]*\bstylesheet\b/iu.test(tag) &&
        away.test(tag.replace(/^[^]*?\bhref/iu, "href")),
    )
  )
    return "a stylesheet from elsewhere";
  if (links.some((tag) => /\brel\s*=\s*["']?canonical\b/iu.test(tag))) return "a canonical address";
  if (tags("base").length > 0) return "a base address";
  if (tags("meta").some((tag) => /\b(?:property|name)\s*=\s*["']?(?:og|twitter):/iu.test(tag)))
    return "sharing tags of a web page";
  return null;
};

/**
 * Whether an agent's write left `file`, a page or part, being written: where the record holds it
 * with elements, with no element in it (an empty file, a newline, a head without a body); where
 * the record holds none of it (a new one: `cat >` lands an empty file before its text), with its
 * drawing not reached yet (`undrawn`). A script that opened it for writing and died, or is still
 * between its open and its write; never a wish, and never a page: what comes after it is the
 * page's make. A page with a body and nothing in it is a page (a blank one); so is a blank page
 * written blank again.
 */
export const unfinishedWrite = (file: string, text: string, held: Held | undefined): boolean =>
  ["screen", "part"].includes(designFileKind(file)) &&
  (cutOpen(text) ||
    (held === undefined || held.id === null
      ? undrawn(file, text)
      : held.ids.length > 0 && idsOf(text, "written").size === 0));

/**
 * Whether a new file's text stops before its drawing: a page's before its body. A part has none (the
 * guide's is one `<template>`, an older one its elements alone): it stops before its template's
 * end, or holds nothing.
 */
const undrawn = (file: string, text: string): boolean =>
  designFileKind(file) !== "part"
    ? !/<body[\s>]/iu.test(text)
    : /<template[\s>]/iu.test(text)
      ? !/<\/template\s*>/iu.test(text)
      : text.trim() === "";

/**
 * Whether a text ends inside a tag (its end is the first `>` outside quotes), a comment, or the
 * raw text of a script or a style: a write cut open there is underway (a script that wrote part
 * and flushed). One cut between two elements or inside a word is a page; what follows changes it.
 * One pass over the text, no parse.
 */
const cutOpen = (text: string): boolean => {
  let lower: string | undefined;
  for (let at = text.indexOf("<"); at >= 0; at = text.indexOf("<", at)) {
    if (text.startsWith("<!--", at)) {
      const end = text.indexOf("-->", at + 4);
      if (end < 0) return true;
      at = end + 3;
      continue;
    }
    // Only a tag's start opens one: `<` before a letter, `/`, `!` or `?`; else it is words.
    if (!/[a-zA-Z/!?]/u.test(text[at + 1] ?? "")) {
      if (at + 1 >= text.length) return true;
      at += 1;
      continue;
    }
    let end = at + 1;
    let quote: string | null = null;
    for (; end < text.length; end += 1) {
      const char = text[end];
      if (quote !== null) {
        if (char === quote) quote = null;
      } else if (char === '"' || char === "'") quote = char;
      else if (char === ">") break;
    }
    if (end >= text.length) return true;
    const name = /^<(script|style)[\s>/]/iu.exec(text.slice(at, at + 8))?.[1]?.toLowerCase();
    at = end + 1;
    if (name !== undefined) {
      lower ??= text.toLowerCase();
      const close = lower.indexOf(`</${name}`, at);
      if (close < 0) return true;
      at = close;
    }
  }
  return false;
};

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
  const keptBefore = kept;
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
    /** Whether records were kept before this start: a repository missing then was lost, not new. */
    keptBefore,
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
const namesMore = (said: HoldsSaid, was: HoldsSaid): boolean => {
  const runsOf = (ranges: string | undefined): ReadonlyArray<readonly [number, number]> =>
    (ranges ?? "")
      .split(",")
      .filter((run) => run !== "")
      .map((run) => {
        const [from = 0, end = from] = run.split("-").map(Number);
        return [from, end] as const;
      });
  // Whether `known`'s runs name every counter of a run: walked run by run, never counter by counter.
  const covered = (
    known: ReadonlyArray<readonly [number, number]>,
    [from, end]: readonly [number, number],
  ) => {
    if (!(from <= end)) return true;
    let at = from;
    for (const [low, high] of known.toSorted((a, b) => a[0] - b[0])) {
      if (at > end || low > at) break;
      if (high >= at) at = high + 1;
    }
    return at > end;
  };
  return said.some(([seat, held, letGo]) => {
    const known = was.find(([one]) => one === seat);
    return (
      runsOf(held).some((run) => !covered(runsOf(known?.[1]), run)) ||
      runsOf(letGo).some((run) => !covered(runsOf(known?.[2]), run))
    );
  });
};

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
