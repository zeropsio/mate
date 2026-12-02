/**
 * A crew run a Mate's card started, as its conversation keeps it once Start was pressed: one line
 * that links to the run (`CrewRunLine`), saying where the run stands now, read off the Mate's crew.
 * The lead's turns that only hold ("Start X in the Crew tab") never reach the Mate's conversation as
 * words; what they wait on is this line's state.
 */
import { crewNeedSentence, crewStoppedWords } from "@t3tools/client-runtime/zerops/crew/phrases";
import type {
  CrewAttention,
  CrewMemberKind,
  CrewRun,
  CrewSnapshot,
  CrewTask,
  Crewmate,
} from "@t3tools/contracts";

/** The line's state: its words and the tone its mark wears. */
export interface CrewRunLineState {
  /** `working`: someone is at it · `waiting`: it waits on the reader · `failed`: it broke. */
  readonly tone: "working" | "waiting" | "failed" | "quiet";
  readonly words: string;
  /** A start that waits past its bound: *Stop* ends it, by its run's id. */
  readonly stop?: string;
}

/** The Mate's crew as the line reads it: who is on it, its tasks, its hosts, what waits on you. */
export type CrewRunLineCrew = Pick<CrewSnapshot, "board" | "hosts" | "attention" | "starting"> & {
  readonly crewmates: ReadonlyArray<Pick<Crewmate, "handle" | "displayName" | "kind">>;
};

export interface CrewRunLineInput {
  /** The card's ask: the run is this card's while the crew's latest run names it. */
  readonly key: string;
  readonly run: CrewRun | null;
  readonly crew: CrewRunLineCrew;
  /** The crewmates whose turn runs now, by handle (`CrewmateView.working`). */
  readonly working: ReadonlySet<string>;
  readonly mateName: string;
}

/** What waits on the reader: an answer, a plan to start, work to look at or let in. */
const WAITS: ReadonlySet<CrewAttention["kind"]> = new Set([
  "question",
  "plan",
  "ready-to-land",
  "show-on-dev",
  "landing-wait",
]);

/** What broke and needs the reader to carry it on. */
const BROKE: ReadonlySet<CrewAttention["kind"]> = new Set([
  "cant-start",
  "check-failed",
  "stalled",
  "parked",
  "conflict",
  "interrupted",
  "copy-missing",
  "conversation-copy",
  "deploy-unreadable",
  "draft-refused",
  "dependency-gone",
]);

/** What each kind of crewmate is doing while its turn runs. */
const AT_WORK: Readonly<Record<CrewMemberKind, string>> = {
  writer: "building",
  reader: "reviewing",
  lead: "planning",
};

/** A task that is over: in the Mate's code, or closed with nothing of its own to add. */
const OVER: ReadonlySet<CrewTask["state"]> = new Set(["landed", "parked", "discarded"]);

const quoted = (title: string): string => `“${title}”`;

/** "1 task", "3 tasks". */
const tasksWord = (count: number): string => (count === 1 ? "1 task" : `${count} tasks`);

/**
 * Where the card's run stands, read off the crew; `null` while the crew's latest run is not the
 * card's (the card still asks for Start, or another run took its place). A run under way stands
 * first on what waits on the reader or broke — the lead's plan waiting for Start (`start`, by its
 * proposed tasks' titles), a crewmate's question (`asks`), any other row (`needs`) — then on who
 * works and on which of the run's own tasks (`working`), else between turns; an ended run on how
 * it ended and what of it landed.
 */
export type CrewRunStanding =
  /** Start was pressed and recorded: the run waits for `waiting` builders' copies to hold its Draft. */
  | {
      readonly kind: "starting";
      readonly waiting: number;
      /** Why it still waits past its bound, and the run *Stop* ends; absent while it moves. */
      readonly late?: { readonly words: string; readonly run: string };
    }
  | { readonly kind: "start"; readonly titles: ReadonlyArray<string> }
  | { readonly kind: "asks"; readonly who: string; readonly question: string }
  | {
      readonly kind: "needs";
      readonly who: string;
      readonly row: CrewAttention;
      readonly broke: boolean;
    }
  | {
      readonly kind: "working";
      readonly who: ReadonlyArray<Pick<Crewmate, "displayName" | "kind">>;
      /** The one at work is on the run's `n`th task of `of`; `null` with one task or none. */
      readonly at: { readonly n: number; readonly of: number } | null;
    }
  | { readonly kind: "between" }
  | { readonly kind: "paused" }
  | { readonly kind: "finishing" }
  | { readonly kind: "ended"; readonly stopped: boolean; readonly landed: number };

export function crewRunStanding(input: Omit<CrewRunLineInput, "mateName">): CrewRunStanding | null {
  const { run, crew, key } = input;
  if (crew.starting !== undefined && crew.starting.ask === key) {
    const late = startRow(crew, key)?.text;
    const run = crew.starting.run;
    return {
      kind: "starting",
      waiting: crew.starting.waiting,
      ...(late == null || run === undefined ? {} : { late: { words: late, run } }),
    };
  }
  if (run === null || run.ask !== key) return null;
  const startedAt = Date.parse(run.startedAt);
  // The run's own tasks: those made since it started, in their numbers' order.
  const tasks = crew.board.tasks
    .filter((task) => task.state !== "discarded" && Date.parse(task.createdAt) >= startedAt)
    .toSorted((a, b) => a.number - b.number);
  switch (run.state) {
    case "finished":
    case "stopped":
      return {
        kind: "ended",
        stopped: run.state === "stopped",
        landed: tasks.filter((task) => task.state === "landed").length,
      };
    case "paused":
      return { kind: "paused" };
    case "finishing":
      return { kind: "finishing" };
    case "running":
      break;
  }
  const nameOf = (handle: string | null): string =>
    crew.crewmates.find((crewmate) => crewmate.handle === handle)?.displayName ?? "The crew";
  const row = crew.attention.find(
    (candidate) => WAITS.has(candidate.kind) || BROKE.has(candidate.kind),
  );
  if (row !== undefined) {
    if (row.kind === "plan")
      return {
        kind: "start",
        titles: tasks.filter((task) => task.state === "proposed").map((task) => task.title),
      };
    if (row.kind === "question" && row.text !== null && row.text.trim() !== "")
      return { kind: "asks", who: nameOf(row.handle), question: row.text.trim() };
    return { kind: "needs", who: nameOf(row.handle), row, broke: BROKE.has(row.kind) };
  }
  const workers = crew.crewmates.filter((crewmate) => input.working.has(crewmate.handle));
  const worker = workers[0];
  if (worker === undefined) return { kind: "between" };
  // Which of the run's tasks it is on: its own that is not over, else the next one not over.
  const own = tasks.findIndex((task) => task.owner === worker.handle && !OVER.has(task.state));
  const next = own === -1 ? tasks.findIndex((task) => !OVER.has(task.state)) : own;
  return {
    kind: "working",
    who: workers,
    at:
      workers.length === 1 && tasks.length > 1 && next !== -1
        ? { n: next + 1, of: tasks.length }
        : null,
  };
}

/** A start's row the card pressed: why it still waits, or why its Draft refused it. */
const startRow = (crew: Pick<CrewRunLineCrew, "attention">, key: string) =>
  crew.attention.find((row) => row.kind === "draft-refused" && row.ask === key);

/**
 * Why this card's start did not begin, in its Draft's words — a copy holding work the Draft lacks,
 * a tree on another branch, a fetch refused — said in place under its Start, which tries again;
 * `null` while none was refused, or while the start still waits.
 */
export function crewStartRefused(
  crew: Pick<CrewRunLineCrew, "attention" | "starting"> | null,
  key: string,
): string | null {
  if (crew === null || crew.starting?.ask === key) return null;
  return startRow(crew, key)?.text ?? null;
}

/** The line's words and tone for where its run stands ("Theo is building · 2 of 3"). */
export function crewRunLineState(input: CrewRunLineInput): CrewRunLineState | null {
  const standing = crewRunStanding(input);
  if (standing === null) return null;
  if (standing.kind === "starting") {
    const copies = standing.waiting === 1 ? "1 copy" : `${standing.waiting} copies`;
    if (standing.late !== undefined) {
      return { tone: "waiting", words: standing.late.words, stop: standing.late.run };
    }
    return {
      tone: "working",
      words: standing.waiting === 0 ? "Starting" : `Bringing ${copies} to the Draft`,
    };
  }
  if (input.run === null) return null;
  switch (standing.kind) {
    case "ended": {
      const how = standing.stopped ? "Stopped" : "Finished";
      return {
        tone: "quiet",
        words: standing.landed === 0 ? how : `${how} · landed ${tasksWord(standing.landed)}`,
      };
    }
    case "paused":
      return { tone: "waiting", words: crewStoppedWords(input.run) };
    case "finishing":
      return { tone: "working", words: "Wrapping up" };
    case "start": {
      const [first] = standing.titles;
      return {
        tone: "waiting",
        words:
          first === undefined
            ? "Waiting for you to start the lead's plan"
            : standing.titles.length === 1
              ? `Waiting for you to start ${quoted(first)}`
              : `Waiting for you to start the lead's plan of ${tasksWord(standing.titles.length)}`,
      };
    }
    case "asks":
      return { tone: "waiting", words: `${standing.who} asks: ${standing.question}` };
    case "needs":
      return {
        tone: standing.broke ? "failed" : "waiting",
        words: `${standing.who}: ${crewNeedSentence(standing.row, input.crew, input.mateName)}`,
      };
    case "between":
      return { tone: "working", words: "The crew is on it" };
    case "working": {
      const [worker] = standing.who;
      if (worker === undefined || standing.who.length > 1)
        return {
          tone: "working",
          words: `${standing.who.map((crewmate) => crewmate.displayName).join(" and ")} are at work`,
        };
      const at = `${worker.displayName} is ${AT_WORK[worker.kind]}`;
      return {
        tone: "working",
        words: standing.at === null ? at : `${at} · ${standing.at.n} of ${standing.at.of}`,
      };
    }
  }
}
