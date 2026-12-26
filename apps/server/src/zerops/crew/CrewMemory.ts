/**
 * CrewMemory — a crewmate's memory (CONCEPT §3A.2, phase C): what outlasts
 * compaction and a fresh start, and the packet and delta built from it.
 *
 * - **Entries** are stored by the supplied records, one row per id (`m<N>`), and none is refused for
 *   how many there are: a model cannot count characters, and one told its memory is full writes over
 *   what it knew. The index is the decisions, lessons, facts and open questions. A note is read on
 *   demand; a handoff belongs to the open task and a new one replaces it; a fact keeps its paths and
 *   the tree's head, and is marked `stale?` once the tree changes those paths.
 * - **Reading is bounded, writing is not**: the packet and a list without a topic take the latest
 *   changed index entries within 2,500 characters and say how many more there are. A list with a
 *   topic reads the rest.
 * - **Every write changes one entry**: an operation yields at most one row
 *   to put or delete, never a regenerated memory (ACE, rulings §3A #8).
 * - **Lessons** from `crew_report` queue as unfiled entries; the crewmate files them itself.
 * - **The packet's memory** is the index with its marks, the open task's
 *   handoff and the unfiled queue (`crewPacketInput`); ground truth comes
 *   from one script over ssh (`groundFromFields`) in the copy `copyOf`
 *   names. A reader and the lead have no copy; a writer whose copy is not
 *   ready yet (no host leased or verified) is told so, never that it is
 *   read-only.
 * - **Ground truth is read within 5 s**: `SessionStart` holds the CLI while
 *   it runs (ARCHITECTURE §9 risk 6), so past the budget, or when the copy
 *   cannot be read, the packet goes without it and says why.
 *
 * @module CrewMemory
 */
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";

import { shellQuote } from "../ZeropsWorkspaceAccess.ts";
import {
  crewResumeDelta,
  crewStatePacket,
  type PacketGround,
  type PacketInput,
  type PacketTask,
} from "./CrewPacket.ts";
import type { CrewMemoryOp, CrewThreadMember, CrewToolText } from "./crewSeams.ts";
import { laneDirectory, type CrewSeat } from "./crewLanes.ts";
import { CrewShell, field, git, readStatus, runFields, shellVariable } from "./CrewShell.ts";
import type { CrewMemoryKind, CrewMemoryRow, CrewStoreError } from "./CrewStore.ts";

/** One memory row, without the crew and the crewmate it belongs to. */
export type CrewMemoryEntry = Omit<CrewMemoryRow, "crew" | "member">;

export type CrewMemoryChange =
  | { readonly kind: "put"; readonly entry: CrewMemoryEntry }
  | { readonly kind: "delete"; readonly id: string }
  | { readonly kind: "none" };

export interface CrewMemoryContext {
  /** The open task's assignment, if any. */
  readonly assignment?: string;
  readonly now: string;
  /** The tree's head, for a fact's `verifiedAt`: later changes to its paths mark it stale. */
  readonly head?: string;
}

export interface CrewMemoryOutcome {
  readonly change: CrewMemoryChange;
  readonly answer: CrewToolText;
}

const INDEX_KINDS: ReadonlySet<CrewMemoryKind> = new Set(["decision", "lesson", "fact", "open"]);
/** How many characters of the index, and of the unfiled lessons, a packet or a list shows. */
const INDEX_SHOWN = 2_500;
/** How many characters of topics a list names, of the older index and of the notes each. */
const TOPICS_SHOWN = 2_500;
const UNFILED_SHOWN = 1_000;
/** How many characters of the latest notes' topics a packet names. */
const NOTES_SHOWN = 500;
/** Per entry, against a pasted file; an entry is a sentence or two. */
export const TEXT_MAX: Readonly<Record<CrewMemoryKind, number>> = {
  decision: 2_000,
  lesson: 2_000,
  fact: 2_000,
  open: 2_000,
  unfiled: 2_000,
  note: 4_000,
  handoff: 2_000,
};

const count = (value: number): string => value.toLocaleString("en-US");

const answered = (text: string, change: CrewMemoryChange): CrewMemoryOutcome => ({
  change,
  answer: { text, isError: false },
});

const refused = (text: string): CrewMemoryOutcome => ({
  change: { kind: "none" },
  answer: { text, isError: true },
});

const unknownEntry = (id: string) =>
  refused(`No entry ${id}: crew_memory list shows your entries.`);

const idNumber = (entry: CrewMemoryEntry): number => Number(entry.id.slice(1)) || 0;

const byLatest = <Entry extends CrewMemoryEntry>(entries: ReadonlyArray<Entry>) =>
  entries.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt) || idNumber(b) - idNumber(a));

/** The latest changed of `entries` first, as many as fit `max` characters and always one. */
const latest = <Entry extends CrewMemoryEntry>(
  entries: ReadonlyArray<Entry>,
  max: number,
  size: (entry: Entry) => number = (entry) =>
    [entry.text, entry.topic ?? "", ...entry.paths].join("").length,
): ReadonlyArray<Entry> => {
  const newestFirst = byLatest(entries);
  let chars = 0;
  const past = newestFirst.findIndex((entry) => (chars += size(entry)) > max);
  return past === -1 ? newestFirst : newestFirst.slice(0, Math.max(1, past));
};

/** The latest changed of `entries` whose topics and ids fit `max` characters of a line. */
const latestTopics = (entries: ReadonlyArray<CrewMemoryEntry>, max: number) =>
  latest(entries, max, (entry) => (entry.topic ?? "").length + entry.id.length + 5);

const indexOf = <Entry extends CrewMemoryEntry>(entries: ReadonlyArray<Entry>) =>
  entries.filter((entry) => INDEX_KINDS.has(entry.kind));
const notesOf = (entries: ReadonlyArray<CrewMemoryEntry>) =>
  entries.filter((entry) => entry.kind === "note");
const unfiledOf = (entries: ReadonlyArray<CrewMemoryEntry>) =>
  entries.filter((entry) => entry.kind === "unfiled");

/** Past the highest id, not the count: a removal leaves a hole an id must not refill. */
const nextMemoryId = (entries: ReadonlyArray<CrewMemoryEntry>): string =>
  `m${Math.max(0, ...entries.map(idNumber)) + 1}`;

const tooLong = (kind: CrewMemoryKind, text: string): CrewMemoryOutcome | undefined =>
  text.length <= TEXT_MAX[kind]
    ? undefined
    : refused(
        `A${kind === "open" ? "n" : ""} ${kind} holds at most ${count(TEXT_MAX[kind])} characters; this one has ${count(text.length)}.`,
      );

const add = (
  entries: ReadonlyArray<CrewMemoryEntry>,
  op: Extract<CrewMemoryOp, { readonly op: "add" }>,
  ctx: CrewMemoryContext,
): CrewMemoryOutcome => {
  const long = tooLong(op.kind, op.text);
  if (long) return long;
  const entry: CrewMemoryEntry = {
    id: nextMemoryId(entries),
    kind: op.kind,
    topic: op.topic,
    text: op.text,
    paths: op.paths ?? [],
    verifiedAt: op.kind === "fact" ? (ctx.head ?? null) : null,
    fromAssignment: ctx.assignment ?? null,
    updatedAt: ctx.now,
  };
  switch (op.kind) {
    case "note": {
      const same = entries.find(
        (candidate) => candidate.kind === "note" && candidate.topic === op.topic,
      );
      if (same) return refused(`A note on "${op.topic}" exists as ${same.id}: update it instead.`);
      break;
    }
    case "handoff": {
      if (ctx.assignment === undefined) {
        return refused("A handoff belongs to a piece, and no piece is open.");
      }
      const current = entries.find(
        (candidate) => candidate.kind === "handoff" && candidate.fromAssignment === ctx.assignment,
      );
      if (current) {
        return answered(`Replaced your handoff ${current.id}.`, {
          kind: "put",
          entry: { ...entry, id: current.id },
        });
      }
      break;
    }
  }
  return answered(`Added ${entry.id}.`, { kind: "put", entry });
};

const label = (entry: CrewMemoryEntry, withTopic: boolean): string =>
  [entry.kind, ...(withTopic && entry.topic !== null ? [entry.topic] : []), ...entry.paths].join(
    " · ",
  );

/** The topics of the entries a list leaves out, each once. */
const topicsOf = (entries: ReadonlyArray<CrewMemoryEntry>): string =>
  [...new Set(entries.flatMap((entry) => entry.topic ?? []))].join(", ");

/**
 * Without a topic: the latest of the index and of the unfiled lessons, the latest notes by topic (a
 * note is read on demand) and the open piece's handoff. With one: that topic's entries, all in full.
 */
const listed = (
  entries: ReadonlyArray<CrewMemoryEntry>,
  topic: string | undefined,
  assignment: string | undefined,
): string => {
  if (topic !== undefined) {
    const onTopic = entries.filter((entry) => entry.topic === topic);
    return onTopic.length === 0
      ? `Nothing on "${topic}".`
      : [
          `On ${topic}:`,
          ...onTopic.map((entry) => `- ${entry.id} [${label(entry, false)}] ${entry.text}`),
        ].join("\n");
  }
  const index = indexOf(entries);
  const shownIndex = latest(index, INDEX_SHOWN);
  const olderIndex = index.filter((entry) => !shownIndex.includes(entry));
  const namedOlder = latestTopics(olderIndex, TOPICS_SHOWN);
  const notes = notesOf(entries);
  const namedNotes = latestTopics(notes, TOPICS_SHOWN);
  // A piece's handoff ends with it: those of earlier pieces would come in full with every list.
  const handoffs = entries.filter(
    (entry) =>
      entry.kind === "handoff" && assignment !== undefined && entry.fromAssignment === assignment,
  );
  const unfiled = unfiledOf(entries);
  const shownUnfiled = latest(unfiled, UNFILED_SHOWN);
  const shown = [
    ...(index.length === 0
      ? []
      : [
          "Index, latest changed first:",
          ...shownIndex.map((entry) => `- ${entry.id} [${label(entry, true)}] ${entry.text}`),
        ]),
    ...(olderIndex.length === 0
      ? []
      : [
          `… ${olderIndex.length} older entries, read them with list and a topic: ${topicsOf(namedOlder)}${namedOlder.length < olderIndex.length ? ", …" : ""}`,
        ]),
    ...(notes.length === 0
      ? []
      : [
          `Notes, read one with list and its topic: ${namedNotes.map((note) => `${note.topic ?? ""} (${note.id})`).join(", ")}${namedNotes.length < notes.length ? `, … ${notes.length - namedNotes.length} older` : ""}`,
        ]),
    ...handoffs.map((handoff) => `Handoff ${handoff.id}: ${handoff.text}`),
    ...(unfiled.length === 0
      ? []
      : [
          "Unfiled lessons, to file with add and then remove:",
          ...shownUnfiled.map((lesson) => `- ${lesson.id} ${lesson.text}`),
          ...(shownUnfiled.length === unfiled.length
            ? []
            : [`… ${unfiled.length - shownUnfiled.length} older, listed once these are filed`]),
        ]),
  ];
  return shown.length === 0 ? "Your memory is empty." : shown.join("\n");
};

/**
 * One `crew_memory` operation against the crewmate's entries, as at most one
 * row to write and the answer the model reads. Each write changes one entry;
 * nothing regenerates the whole memory.
 */
export const applyMemoryOp = (
  entries: ReadonlyArray<CrewMemoryEntry>,
  op: CrewMemoryOp,
  ctx: CrewMemoryContext,
): CrewMemoryOutcome => {
  switch (op.op) {
    case "add":
      return add(entries, op, ctx);
    case "update": {
      const current = entries.find((entry) => entry.id === op.id);
      if (!current) return unknownEntry(op.id);
      const long = tooLong(current.kind, op.text);
      if (long) return long;
      return answered(`Updated ${current.id}.`, {
        kind: "put",
        entry: {
          ...current,
          text: op.text,
          verifiedAt: current.kind === "fact" ? (ctx.head ?? null) : current.verifiedAt,
          updatedAt: ctx.now,
        },
      });
    }
    case "remove":
      return entries.some((entry) => entry.id === op.id)
        ? answered(`Removed ${op.id}.`, { kind: "delete", id: op.id })
        : unknownEntry(op.id);
    case "list":
      return answered(listed(entries, op.topic, ctx.assignment), { kind: "none" });
  }
};

/**
 * `crew_report`'s lessons, queued as unfiled entries for the crewmate to
 * file. Blank lessons are skipped and long ones cut.
 */
export const recordLessons = (
  entries: ReadonlyArray<CrewMemoryEntry>,
  lessons: ReadonlyArray<string>,
  ctx: CrewMemoryContext,
): ReadonlyArray<CrewMemoryChange> => {
  const added: Array<CrewMemoryEntry> = [];
  for (const lesson of lessons.map((text) => text.trim()).filter((text) => text !== "")) {
    added.push({
      id: nextMemoryId([...entries, ...added]),
      kind: "unfiled",
      topic: null,
      text:
        lesson.length <= TEXT_MAX.unfiled ? lesson : `${lesson.slice(0, TEXT_MAX.unfiled - 1)}…`,
      paths: [],
      verifiedAt: null,
      fromAssignment: ctx.assignment ?? null,
      updatedAt: ctx.now,
    });
  }
  return added.map((entry) => ({ kind: "put", entry }));
};

/**
 * The state packet's input from the crewmate's memory: the latest of the index with its
 * `stale?` marks, the open task's handoff, and the latest unfiled lessons.
 * A note's text stays out, read on demand; the topics of the latest notes say what there is.
 */
export const crewPacketInput = (input: {
  readonly seq: number;
  readonly task: PacketTask | undefined;
  /** The open task's assignment, whose handoff the packet carries. */
  readonly assignment: string | undefined;
  readonly ground: PacketGround;
  readonly entries: ReadonlyArray<CrewMemoryEntry>;
  /** Facts whose paths changed on the tree since they were verified. */
  readonly stale: ReadonlySet<string>;
}): PacketInput => ({
  seq: input.seq,
  task: input.task,
  ground: input.ground,
  handoff:
    input.assignment === undefined
      ? undefined
      : input.entries.find(
          (entry) => entry.kind === "handoff" && entry.fromAssignment === input.assignment,
        )?.text,
  index: latest(indexOf(input.entries), INDEX_SHOWN).map((entry) => ({
    id: entry.id,
    kind: entry.kind,
    text: entry.text,
    stale: input.stale.has(entry.id),
  })),
  indexSize: indexOf(input.entries).length,
  notes: latestTopics(notesOf(input.entries), NOTES_SHOWN).map((note) => note.topic ?? note.id),
  notesSize: notesOf(input.entries).length,
  unfiled: latest(unfiledOf(input.entries), UNFILED_SHOWN).map((entry) => ({
    id: entry.id,
    text: entry.text,
  })),
  unfiledSize: unfiledOf(input.entries).length,
});

/** The `key<TAB>value` lines a crew script prints (CrewShell `fields`). */
type ScriptFields = ReadonlyArray<readonly [string, string]>;

const valuesOf = (fields: ScriptFields, key: string): ReadonlyArray<string> =>
  fields.filter(([name]) => name === key).map(([, value]) => value);

/**
 * Ground truth from the packet script's output: the copy's tip, status and
 * diffstat, plus the facts whose paths the tree changed since they were
 * verified. The last check and the resets are the engine's own records.
 */
const groundFromFields = (
  fields: ScriptFields,
  known: {
    readonly copy: CrewmateCopy;
    readonly lastCheck?: string;
    readonly resets: ReadonlyArray<string>;
  },
): { readonly ground: PacketGround; readonly stale: ReadonlySet<string> } => {
  const stale = new Set(valuesOf(fields, "stale"));
  if (known.copy.kind === "none") {
    return { ground: { unavailable: "a read-only crewmate has no copy of the code" }, stale };
  }
  if (known.copy.kind === "not-ready") {
    return { ground: { unavailable: "your copy of the code is not ready yet" }, stale };
  }
  const [tip] = valuesOf(fields, "tip");
  if (tip === undefined) {
    const [reason = "the copy could not be read"] = valuesOf(fields, "unavailable");
    return { ground: { unavailable: reason }, stale };
  }
  return {
    ground: {
      tip,
      status: valuesOf(fields, "status"),
      diffstat: valuesOf(fields, "diffstat"),
      ...(known.lastCheck === undefined ? {} : { lastCheck: known.lastCheck }),
      resets: known.resets,
    },
    stale,
  };
};

/**
 * How long a read over ssh may hold a session start: `SessionStart` blocks
 * the CLI (ARCHITECTURE §9 risk 6). Past it the packet goes without ground
 * truth and says so.
 */
const GROUND_BUDGET = Duration.seconds(5);

/** A crewmate's copy of the code: on its lane's host, not ready yet, or none (a reader, the lead). */
export type CrewmateCopy =
  | { readonly kind: "on"; readonly host: string }
  | { readonly kind: "not-ready" }
  | { readonly kind: "none" };

/**
 * The copy a crewmate's packet reads, judged by its kind: a writer's lane is known only once its
 * host is leased and verified, and until then its copy is not ready, never absent.
 */
export const copyOf = (member: Pick<CrewThreadMember, "kind" | "prompt">): CrewmateCopy => {
  if (member.kind !== "writer") return { kind: "none" };
  const shaped = member.prompt.member;
  return shaped.kind === "writer" ? { kind: "on", host: shaped.lane.host } : { kind: "not-ready" };
};

/** The host of a crewmate's copy, when it has one to read. */
const hostOf = (member: CrewThreadMember): string | undefined => {
  const copy = copyOf(member);
  return copy.kind === "on" ? copy.host : undefined;
};

/** The open task as the engine knows it: the packet's view, and what only the engine records. */
export interface CrewMemoryTask extends PacketTask {
  readonly assignment: string;
  readonly lastCheck?: string;
  /** Resets of the copy since the last packet, as facts. */
  readonly resets: ReadonlyArray<string>;
}

export interface CrewMemoryService {
  /** `crew_memory`: one operation, at most one row written, and the answer. */
  readonly apply: (
    member: CrewThreadMember,
    op: CrewMemoryOp,
    assignment: string | undefined,
  ) => Effect.Effect<CrewToolText, CrewStoreError>;
  /** `crew_report`'s lessons, queued as unfiled entries. */
  readonly recordLessons: (
    member: CrewThreadMember,
    lessons: ReadonlyArray<string>,
    assignment: string | undefined,
  ) => Effect.Effect<void, CrewStoreError>;
  /** The state packet, for `SessionStart` on startup, compact and clear. */
  readonly packet: (
    member: CrewThreadMember,
    task: CrewMemoryTask | undefined,
  ) => Effect.Effect<string, CrewStoreError>;
  /** The resume delta, for `SessionStart` on resume. */
  readonly delta: (
    member: CrewThreadMember,
    task: CrewMemoryTask | undefined,
  ) => Effect.Effect<string, CrewStoreError>;
}

/** The crew owner stores these rows in `engine_crew_memory`, one change at a time. */
export interface CrewMemoryRecords {
  readonly entries: (
    crew: string,
    handle: string,
  ) => Effect.Effect<ReadonlyArray<CrewMemoryRow>, CrewStoreError>;
  readonly write: (
    member: CrewThreadMember,
    change: CrewMemoryChange,
  ) => Effect.Effect<void, CrewStoreError>;
  /** The crew's sequence the packet's header names. */
  readonly seq: (crew: string) => Effect.Effect<number, CrewStoreError>;
}

/** The memory service over `records`, its ground truth read through the crew's shell. */
export const makeOver = (records: CrewMemoryRecords) =>
  Effect.gen(function* () {
    const shell = yield* CrewShell;
    const store = {
      memory: records.entries,
    };

    /** The tree's head on `host`, or nothing when it cannot be read in time. */
    const headOn = (host: string | undefined) =>
      host === undefined
        ? Effect.succeed(undefined)
        : runFields(
            shell,
            host,
            "memoryHead",
            `printf 'head\\t%s\\n' "$(${git("integration", ["rev-parse", "HEAD"])})"\n`,
            GROUND_BUDGET,
          ).pipe(
            Effect.map((out) => field(out, "head")),
            Effect.timeoutOrElse({
              duration: GROUND_BUDGET,
              orElse: () => Effect.succeed(undefined),
            }),
            Effect.orElseSucceed(() => undefined),
          );

    /** Prints `line<TAB><each line of the command's output>`. */
    const eachLine = (key: string, command: string) =>
      `${command} 2>/dev/null | while IFS= read -r line; do printf '${key}\\t%s\\n' "$line"; done\n`;

    /**
     * One script: which facts the tree changed under, then the copy's tip,
     * status and diffstat against the dispatch commit.
     */
    const groundScript = (
      seat: CrewSeat,
      host: string,
      facts: ReadonlyArray<CrewMemoryRow>,
      dispatchCommit: string | undefined,
    ): string => {
      const lane = shellQuote(laneDirectory(seat));
      const at = { lane: seat };
      return (
        `H=$(${git("integration", ["rev-parse", "HEAD"])})\n` +
        facts
          .map(
            (fact) =>
              `if ! out=$(${git("integration", ["diff", "--name-only", fact.verifiedAt ?? "", shellVariable("H"), "--", ...fact.paths])} 2>/dev/null) || [ -n "$out" ]; then printf 'stale\\t%s\\n' ${shellQuote(fact.id)}; fi\n`,
          )
          .join("") +
        `if [ -d ${lane} ]; then\n` +
        `printf 'tip\\t%s\\n' "$(${git(at, ["rev-parse", "HEAD"])})"\n` +
        readStatus("changes", at) +
        `[ -z "$changes" ] || printf '%s\\n' "$changes" | sed 's/^/status\t/'\n` +
        (dispatchCommit === undefined
          ? ""
          : eachLine("diffstat", git(at, ["diff", "--stat", dispatchCommit]))) +
        `else\n` +
        `printf 'unavailable\\t%s\\n' ${shellQuote(`your copy ${laneDirectory(seat)} is missing on ${host}`)}\n` +
        `fi\n`
      );
    };

    /** Ground truth within the budget, or a packet that says it has none. */
    const groundFor = (
      member: CrewThreadMember,
      entries: ReadonlyArray<CrewMemoryRow>,
      task: CrewMemoryTask | undefined,
    ) => {
      const copy = copyOf(member);
      const known = {
        copy,
        resets: task?.resets ?? [],
        ...(task?.lastCheck === undefined ? {} : { lastCheck: task.lastCheck }),
      };
      if (copy.kind !== "on") return Effect.succeed(groundFromFields([], known));
      const { host } = copy;
      const facts = entries.filter(
        (entry) => entry.kind === "fact" && entry.verifiedAt !== null && entry.paths.length > 0,
      );
      const unavailable = (reason: string) => Effect.succeed([["unavailable", reason] as const]);
      return runFields(
        shell,
        host,
        "memoryGround",
        groundScript(member, host, facts, task?.dispatchCommit),
        GROUND_BUDGET,
      ).pipe(
        Effect.timeoutOrElse({
          duration: GROUND_BUDGET,
          orElse: () => unavailable(`${host} did not answer within 5 s`),
        }),
        Effect.catch(() => unavailable(`the copy on ${host} could not be read`)),
        Effect.map((fields) => groundFromFields(fields, known)),
      );
    };

    const seqOf = records.seq;

    const packet: CrewMemoryService["packet"] = (member, task) =>
      Effect.gen(function* () {
        const entries = yield* store.memory(member.crew, member.handle);
        // Only the facts the packet shows are checked against the tree: its time is the session's start.
        const { ground, stale } = yield* groundFor(
          member,
          latest(indexOf(entries), INDEX_SHOWN),
          task,
        );
        return crewStatePacket(
          crewPacketInput({
            seq: yield* seqOf(member.crew),
            task,
            assignment: task?.assignment,
            ground,
            entries,
            stale,
          }),
        );
      });

    const delta: CrewMemoryService["delta"] = (member, task) =>
      Effect.gen(function* () {
        const { ground } = yield* groundFor(member, [], task);
        return crewResumeDelta({ seq: yield* seqOf(member.crew), task, ground });
      });

    const write = records.write;

    const apply: CrewMemoryService["apply"] = (member, op, assignment) =>
      Effect.gen(function* () {
        const entries = yield* store.memory(member.crew, member.handle);
        const verifies =
          (op.op === "add" && op.kind === "fact") ||
          (op.op === "update" &&
            entries.some((entry) => entry.id === op.id && entry.kind === "fact"));
        const head = verifies ? yield* headOn(hostOf(member)) : undefined;
        const now = DateTime.formatIso(yield* DateTime.now);
        const outcome = applyMemoryOp(entries, op, {
          now,
          ...(assignment === undefined ? {} : { assignment }),
          ...(head === undefined ? {} : { head }),
        });
        yield* write(member, outcome.change);
        return outcome.answer;
      });

    const recordLessonsOf: CrewMemoryService["recordLessons"] = (member, lessons, assignment) =>
      Effect.gen(function* () {
        const entries = yield* store.memory(member.crew, member.handle);
        const now = DateTime.formatIso(yield* DateTime.now);
        const changes = recordLessons(entries, lessons, {
          now,
          ...(assignment === undefined ? {} : { assignment }),
        });
        yield* Effect.forEach(changes, (change) => write(member, change), { discard: true });
      });

    return { apply, recordLessons: recordLessonsOf, packet, delta } satisfies CrewMemoryService;
  });
