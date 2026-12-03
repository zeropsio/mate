/**
 * A Board task's life, as every surface that draws it says it — its card in a conversation, its
 * row on the Board, its opened panel's head: its current stop, its words and their ink, whether
 * work runs there now, whether it waits on the reader, its one fact and its crew's count. One
 * answer: the surfaces only lay it out; what leads it is the Board's row's lead (`rowLead`).
 */
import { PHASE_WORDS, WORK_STATE_WORDS } from "@t3tools/client-runtime/zerops";
import type { BoardRow } from "../projectAutomation/taskBoard.logic";

/** The stops of a task's life, in order. */
export const TASK_STOPS = ["board", "taken", "draft", "merged", "live"] as const;
export type TaskStop = (typeof TASK_STOPS)[number];

/** What each stop is called, on its mark and under it. */
export const TASK_STOP_NAMES: Readonly<Record<TaskStop, string>> = {
  board: "On the Board",
  taken: "Taken",
  draft: PHASE_WORDS.draft,
  merged: PHASE_WORDS.stage,
  live: PHASE_WORDS.production,
};

/** A stop's ink: grey at rest, blue at work or to look at, green landed, amber for the reader, red failed. */
export type TaskLifeTone = "neutral" | "info" | "success" | "warning" | "danger";

/**
 * A proposal its Mate made in a conversation, before the Board holds it: still asked, its put
 * under way, refused by HQ, put off (Not now), or closed by its Mate.
 */
export type TaskProposal = "asking" | "putting" | "refused" | "declined" | "closed";

/** What of the Board's row a task's life reads. */
export type TaskLifeRow = Pick<
  BoardRow,
  | "status"
  | "lane"
  | "holder"
  | "position"
  | "briefQueued"
  | "linkedStanding"
  | "change"
  | "asks"
  | "broken"
  | "needs"
  | "origin"
  | "question"
  | "why"
  | "cost"
  | "crew"
>;

export interface TaskLifeInput {
  /** A proposal not on the Board yet; `null` once it was put. */
  readonly proposal: TaskProposal | null;
  /** The task as the Board reads it; `null` while not read. */
  readonly row: TaskLifeRow | null;
  /** The name the Mate that has it goes by: its face's, else HQ's; `null` where none is known. */
  readonly holder: string | null;
  /**
   * What the Mate that has it does, as the reader's menu draws its face; `null` where the menu does
   * not list it, and nothing is known of it beyond the Board.
   */
  readonly mood: "working" | "needs" | "idle" | null;
  /** Merged, where its changes stand on Stage in a line's words (`taskStageWords`); none: not said. */
  readonly stage?: { readonly words: string; readonly failed: boolean } | null | undefined;
}

export interface TaskLife {
  /** Its stops: all five, or four where its line ends at Merged (no release says more). */
  readonly stops: ReadonlyArray<TaskStop>;
  /** The stop it stands at, an index of `stops`; -1 while not on the Board. */
  readonly at: number;
  /** It ended there, short of its last stop: stopped, failed, closed, done, put off. */
  readonly ended: boolean;
  readonly words: string;
  readonly tone: TaskLifeTone;
  /** Its Mate works on it now: the lit stop breathes. */
  readonly pulse: boolean;
  /** It waits on the reader: their answer, their need dropped. Its words stand out. */
  readonly yours: boolean;
  /** The one fact under its words, said on demand; `null`: none. */
  readonly fact: string | null;
  /** Its crew's count of pieces, where its Mate's crew told HQ one. */
  readonly crew: { readonly done: number; readonly total: number } | null;
}

const LIVE_STOPS = TASK_STOPS;
const MERGED_STOPS = TASK_STOPS.slice(0, 4);

/** "2nd", "3rd", "11th", "21st". */
export function queuePositionWords(place: number): string {
  const tens = place % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][place % 10] ?? "th");
  return `${String(place)}${suffix} in line`;
}

const quoted = (title: string | null) => (title === null ? "a task that ended" : `“${title}”`);

/** “A”, “A and B”, “A, B and C”. */
function listed(said: ReadonlyArray<string>): string {
  if (said.length <= 1) return said.join("");
  return `${said.slice(0, -1).join(", ")} and ${said.at(-1) ?? ""}`;
}

/** Who has it, in a line's words: "your Lark", "Rhea’s Moss", "Sol"; `null`: nobody. */
export function whose(row: Pick<TaskLifeRow, "holder">, name: string | null): string | null {
  const { holder } = row;
  if (holder === null) return null;
  if (holder.kind === "pool") return name ?? holder.name;
  return mateHolderName(name ?? holder.mate, holder.name);
}

/** A person's Mate, in a line's words, or the person alone if the Mate's name is unread. */
export function mateHolderName(mate: string | null, person: string): string {
  if (mate === null) return person;
  return person === "you" ? `your ${mate}` : `${person}’s ${mate}`;
}

/**
 * Who has it, as the face that leads it names it on hover and its panel says it: "With your Lark",
 * "With Rhea’s Moss", "With Sol"; `null`: nobody. `name` is its Mate's face's name, where known.
 */
export function taskHolderWords(
  row: Pick<TaskLifeRow, "holder">,
  name: string | null,
): string | null {
  const who = whose(row, name);
  return who === null ? null : `With ${who}`;
}

const capital = (said: string): string => said.charAt(0).toUpperCase() + said.slice(1);

/** The next work is already with a Mate, where HQ names it. */
export function taskHandoffWords(mate: string | null): string {
  return mate === null ? "Taken · waits to start" : `${mate} takes it next`;
}

/** A cost worth saying: a pool Mate's report, never "—". */
const spentSoFar = (cost: string): string | null =>
  cost === "" || cost === "—" ? null : `${cost} spent so far`;

interface Standing {
  readonly stop: TaskStop;
  readonly words: string;
  readonly tone: TaskLifeTone;
  readonly fact: string | null;
  readonly pulse?: boolean;
  readonly yours?: boolean;
  readonly ended?: boolean;
  /** Its line ends at Merged: nothing says whether it went live. */
  readonly endsMerged?: boolean;
}

/** Where a task the Board holds stands. */
function standingOf(
  row: TaskLifeRow,
  holder: string | null,
  mood: TaskLifeInput["mood"],
  stage: TaskLifeInput["stage"],
): Standing {
  const change = row.change?.said ?? null;
  // Merged: its change, and where it stands on Stage; a failed Stage build in the failure's ink.
  const merged = (fact: string | null): Pick<Standing, "fact" | "tone"> =>
    stage === null || stage === undefined
      ? { fact, tone: "success" }
      : {
          fact: change === null ? stage.words : `${change} · ${stage.words}`,
          tone: stage.failed ? "danger" : "success",
        };
  // How far it got: its change, else the Mate that had it, else the Board.
  const reached: TaskStop = row.change !== null ? "draft" : row.holder !== null ? "taken" : "board";
  const name = holder ?? (row.holder?.kind === "pool" ? row.holder.name : row.holder?.mate) ?? null;
  const mate = name ?? "Its Mate";
  switch (row.status) {
    case "held": {
      if (row.broken.length > 0) {
        const waitsOnReader = row.asks === "you";
        const broke = row.broken.map((need) => quoted(need.title));
        return {
          stop: "board",
          words: waitsOnReader ? "Waiting for you" : `Waits on ${row.asks ?? "a person"}`,
          tone: waitsOnReader ? "warning" : "neutral",
          yours: waitsOnReader,
          fact: `${capital(listed(broke))} ended before it`,
        };
      }
      const waiting = row.needs.filter((need) => need.state === "waiting");
      return {
        stop: "board",
        words: "Waits for other tasks",
        tone: "neutral",
        fact:
          waiting.length === 0
            ? null
            : `After ${listed(waiting.map((need) => quoted(need.title)))}`,
      };
    }
    case "queued":
      return {
        stop: "board",
        words:
          row.position === null
            ? "On the Board"
            : row.position === 1
              ? "Next in line"
              : queuePositionWords(row.position),
        tone: "neutral",
        fact: row.origin.full === "" ? null : row.origin.full,
      };
    case "waiting": {
      const yours = row.asks === "you";
      return {
        stop: reached,
        words: yours
          ? "Waiting for you"
          : row.asks === null
            ? "Waits on a person"
            : `Asks ${row.asks}`,
        tone: yours ? "warning" : "neutral",
        yours,
        fact: row.question === null ? null : `${mate} asks: ${row.question}`,
      };
    }
    case "review":
      return row.linkedStanding === "checked"
        ? { stop: "draft", words: WORK_STATE_WORDS.checked, tone: "success", fact: change }
        : { stop: "draft", words: "Draft ready", tone: "info", fact: change };
    case "stopping":
      return { stop: reached, words: "Stopping", tone: "neutral", fact: null };
    case "starting":
      return { stop: reached, words: `${mate} is starting`, tone: "info", pulse: true, fact: null };
    case "taken":
    case "working": {
      const crew = row.crew;
      if (crew !== null) {
        const taker = row.holder?.kind === "person" ? row.holder.name : null;
        switch (crew.state) {
          case "working":
            return { stop: reached, words: "Crew at work", tone: "info", pulse: true, fact: null };
          case "waiting":
            return taker === "you"
              ? {
                  stop: reached,
                  words: "Waiting for you",
                  tone: "warning",
                  yours: true,
                  fact: "Its crew waits on your answer",
                }
              : {
                  stop: reached,
                  words: `Waits on ${taker ?? "a person"}`,
                  tone: "neutral",
                  fact: "Its crew waits on an answer",
                };
          case "paused":
            return { stop: reached, words: "Crew paused", tone: "neutral", fact: null };
          case "finished":
            return { stop: reached, words: "Crew finished", tone: "neutral", fact: null };
          case "stopped":
            return { stop: reached, words: "Crew stopped", tone: "neutral", fact: null };
        }
      }
      if (row.briefQueued)
        return {
          stop: reached,
          words: taskHandoffWords(holder),
          tone: "neutral",
          fact: null,
        };
      // A pool Mate's work is the Board's to say; a person's Mate's, its face's in the menu.
      const atWork = row.holder?.kind === "pool" ? row.status === "working" : mood === "working";
      if (atWork)
        return {
          stop: reached,
          words: `${mate} is at work`,
          tone: "info",
          pulse: true,
          fact: spentSoFar(row.cost),
        };
      const who = whose(row, holder);
      return {
        stop: reached,
        words: who === null ? "Taken" : `With ${who}`,
        tone: "info",
        fact: null,
      };
    }
    case "unreleased":
      return {
        stop: "merged",
        words: PHASE_WORDS.stage,
        ...merged(
          change === null
            ? "Goes live with the next release"
            : `${change} goes live with the next release`,
        ),
      };
    case "live":
      return { stop: "live", words: PHASE_WORDS.production, tone: "success", fact: change };
    case "merged":
    case "final":
      return { stop: "merged", words: PHASE_WORDS.stage, ...merged(change), endsMerged: true };
    case "closed":
      return { stop: reached, words: "Closed", tone: "neutral", ended: true, fact: change };
    case "done":
      return { stop: reached, words: "Done", tone: "success", ended: true, fact: null };
    case "failed":
      return { stop: reached, words: "Failed", tone: "danger", ended: true, fact: row.why };
    case "stopped":
      return { stop: reached, words: "Stopped", tone: "neutral", ended: true, fact: row.why };
  }
}

/** Where a proposal not on the Board stands: before its first stop. */
const PROPOSAL_WORDS: Readonly<Record<TaskProposal, string>> = {
  asking: "Not on the Board yet",
  putting: "Not on the Board yet",
  refused: "Not on the Board yet",
  declined: "Not now",
  closed: "Closed",
};

/** A task's life (`TaskLife`), from its proposal or its row on the Board. */
export function taskLife(input: TaskLifeInput): TaskLife {
  const { proposal, row } = input;
  if (proposal !== null || row === null) {
    const words = proposal === null ? "On the Board" : PROPOSAL_WORDS[proposal];
    return {
      stops: LIVE_STOPS,
      at: proposal === null ? 0 : -1,
      ended: proposal === "declined" || proposal === "closed",
      words,
      tone: "neutral",
      pulse: false,
      yours: false,
      fact: null,
      crew: null,
    };
  }
  const standing = standingOf(row, input.holder, input.mood, input.stage);
  const stops = standing.endsMerged === true ? MERGED_STOPS : LIVE_STOPS;
  const ended = standing.ended === true;
  const crew = row.crew;
  return {
    stops,
    at: stops.indexOf(standing.stop),
    ended,
    words: standing.words,
    tone: standing.tone,
    pulse: standing.pulse === true,
    yours: standing.yours === true,
    fact: standing.fact,
    crew: crew === null || crew.total === 0 ? null : { done: crew.done, total: crew.total },
  };
}
