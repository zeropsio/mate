import { WORK_ENDED_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { workOperationText, workStep } from "@t3tools/client-runtime/zerops/work/workStep";
/**
 * A Board task's life, as every surface that draws it says it — its card in a conversation, its
 * row on the Board, its opened panel's head: its line of stops, its words and their ink, whether
 * work runs there now, whether it waits on the reader, its one fact and its crew's count. One
 * answer: the surfaces only lay it out; who leads it is the Board's row's lead (`rowLead`).
 */
import {
  BUILD_SUMMARY_WORDS,
  PHASE_WORDS,
  type ChangeStageState,
  type WorkState,
} from "@t3tools/client-runtime/zerops";
import type { BoardRow } from "../projectAutomation/taskBoard.logic";

/** A taken task its Mate answered without code, waiting on its taker's Mark done. */
export const ANSWERED_WORDS = "Answered";

/**
 * The stops of a piece of work's line: the Board's own lanes, so a row's lit stop is the lane it
 * stands in (`workLine`).
 */
export type TaskStop = WorkState;

/** What each stop is called, on its mark and under it: its lane's heading. */
export const TASK_STOP_NAMES: Readonly<Record<TaskStop, string>> = {
  notStarted: "Not started",
  making: PHASE_WORDS.draft,
  checked: PHASE_WORDS.preview,
  merged: PHASE_WORDS.stage,
  live: PHASE_WORDS.production,
  ended: WORK_ENDED_WORD,
};

/** Work that makes code: to production. */
const CODE_LINE: ReadonlyArray<TaskStop> = ["notStarted", "making", "checked", "merged", "live"];
/** Code where nothing says it goes live: its line ends at Merged. */
const MERGED_LINE: ReadonlyArray<TaskStop> = CODE_LINE.slice(0, 4);
/** Work that ended without code reaching main: done, failed, stopped, closed. */
const NO_CODE_LINE: ReadonlyArray<TaskStop> = ["notStarted", "making", "ended"];

/**
 * A piece of work's line, lit at the lane it stands in: to Live for code, to Merged where nothing
 * says it goes live (`endsMerged`), and the shorter line to Done for work that ended without code
 * reaching main. A lane holds only rows lit at its own stop, and a finished row is lit to its end.
 */
export function workLine(
  lane: WorkState,
  endsMerged: boolean,
): { readonly stops: ReadonlyArray<TaskStop>; readonly at: number } {
  const stops = lane === "ended" ? NO_CODE_LINE : endsMerged ? MERGED_LINE : CODE_LINE;
  return { stops, at: stops.indexOf(lane) };
}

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
  | "failure"
  | "lane"
  | "holder"
  | "position"
  | "briefQueued"
  | "atWork"
  | "answered"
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
  /** The Stage build standing of its merged changes. */
  readonly stage?: ChangeStageState["kind"] | undefined;
}

export interface TaskLife {
  /** Its stops (`workLine`): to Live, to Merged where no release says more, or to Done. */
  readonly stops: ReadonlyArray<TaskStop>;
  /** The stop it stands at, an index of `stops`: its lane's; -1 while not on the Board. */
  readonly at: number;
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
  readonly words: string;
  readonly tone: TaskLifeTone;
  readonly fact: string | null;
  readonly pulse?: boolean;
  readonly yours?: boolean;
  /** Its line ends at Merged: nothing says whether it went live. */
  readonly endsMerged?: boolean;
  /** Its Mate answered it without code: its line is the one to Done, Done not reached yet. */
  readonly answered?: boolean;
}

/** Where a task the Board holds stands. */
function taskRowStanding(
  row: TaskLifeRow,
  holder: string | null,
  stage: TaskLifeInput["stage"],
): Standing {
  const change = row.change?.said ?? null;
  const merged = (fact: string | null): Pick<Standing, "fact" | "tone"> => {
    const stageWords =
      stage === undefined || stage === "failed" ? undefined : BUILD_SUMMARY_WORDS.stage[stage];
    return {
      fact: stageWords === undefined ? fact : [change, stageWords].filter(Boolean).join(" · "),
      tone: "success",
    };
  };
  const name = holder ?? (row.holder?.kind === "pool" ? row.holder.name : row.holder?.mate) ?? null;
  switch (row.status) {
    case "held": {
      if (row.broken.length > 0) {
        const waitsOnReader = row.asks === "you";
        const broke = row.broken.map((need) => quoted(need.title));
        return {
          words: waitsOnReader ? "Waiting for you" : `Waits on ${row.asks ?? "a person"}`,
          tone: waitsOnReader ? "warning" : "neutral",
          yours: waitsOnReader,
          fact: `${capital(listed(broke))} ended before it`,
        };
      }
      const waiting = row.needs.filter((need) => need.state === "waiting");
      return {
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
        words: yours
          ? "Waiting for you"
          : row.asks === null
            ? "Waits on a person"
            : `Asks ${row.asks}`,
        tone: yours ? "warning" : "neutral",
        yours,
        fact:
          row.question === null
            ? null
            : name === null
              ? row.question
              : `${name} asks: ${row.question}`,
      };
    }
    case "review":
      return row.linkedStanding === "checked"
        ? { words: PHASE_WORDS.preview, tone: "success", fact: change }
        : {
            words: workStep(
              { state: "making", ask: { kind: "accept", since: "" } },
              {},
              { mateName: "Its Mate", person: () => undefined },
            ).word,
            tone: "info",
            fact: change,
          };
    case "stopping":
      return { words: "Stopping", tone: "neutral", fact: null };
    case "starting":
      return {
        words: name === null ? "Starting" : `${name} is starting`,
        tone: "info",
        pulse: true,
        fact: null,
      };
    case "taken":
    case "working": {
      const crew = row.crew;
      if (crew !== null) {
        const taker = row.holder?.kind === "person" ? row.holder.name : null;
        switch (crew.state) {
          case "working":
            return { words: "Crew at work", tone: "info", pulse: true, fact: null };
          case "waiting":
            return taker === "you"
              ? {
                  words: "Waiting for you",
                  tone: "warning",
                  yours: true,
                  fact: "Its crew waits on your answer",
                }
              : {
                  words: `Waits on ${taker ?? "a person"}`,
                  tone: "neutral",
                  fact: "Its crew waits on an answer",
                };
          case "paused":
            return { words: "Crew paused", tone: "neutral", fact: null };
          case "finished":
            return { words: "Crew finished", tone: "neutral", fact: null };
          case "stopped":
            return { words: "Crew stopped", tone: "neutral", fact: null };
        }
      }
      if (row.briefQueued)
        return {
          words: taskHandoffWords(holder),
          tone: "neutral",
          fact: null,
        };
      // Answered without code: it waits on its taker's Mark done, its line the one of work that
      // needs no code, short of Done.
      if (row.answered) {
        const yours = row.holder?.kind === "person" && row.holder.name === "you";
        return {
          words: ANSWERED_WORDS,
          tone: yours ? "warning" : "neutral",
          yours,
          fact: null,
          answered: true,
        };
      }
      if (row.atWork)
        return {
          words: name === null ? (workOperationText("task", {})?.word ?? "") : `${name} is at work`,
          tone: "info",
          pulse: true,
          fact: spentSoFar(row.cost),
        };
      const who = whose(row, holder);
      return {
        words: who === null ? "Taken" : `With ${who}`,
        tone: "info",
        fact: null,
      };
    }
    case "unreleased":
      return {
        words: PHASE_WORDS.stage,
        ...merged(
          change === null
            ? "Goes live with the next release"
            : `${change} goes live with the next release`,
        ),
      };
    case "live":
      return { words: PHASE_WORDS.production, tone: "success", fact: change };
    case "merged":
    case "final":
      return { words: PHASE_WORDS.stage, ...merged(change), endsMerged: true };
    case "closed":
      return { words: "Closed", tone: "neutral", fact: change };
    case "done":
      return { words: "Done", tone: "success", fact: null };
    case "failed":
      return {
        words: workOperationText("task", { failed: true })?.word ?? "",
        tone: "danger",
        fact: row.why,
      };
    case "stopped":
      return { words: "Stopped", tone: "neutral", fact: row.why };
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
      // Put, not read yet: at its first stop; a proposal stands before it.
      stops: workLine("notStarted", false).stops,
      at: proposal === null ? 0 : -1,
      words,
      tone: "neutral",
      pulse: false,
      yours: false,
      fact: null,
      crew: null,
    };
  }
  const normal = taskRowStanding(row, input.holder, input.stage);
  const failure = row.failure ?? (input.stage === "failed" ? "stage" : undefined);
  const standing: Standing =
    failure === undefined
      ? normal
      : {
          ...normal,
          words: workOperationText(failure, { failed: true })?.word ?? "Stopped",
          tone: "danger",
          pulse: false,
          yours: false,
        };
  const crew = row.crew;
  return {
    ...(standing.answered === true
      ? { stops: NO_CODE_LINE, at: NO_CODE_LINE.indexOf(row.lane) }
      : workLine(row.lane, standing.endsMerged === true)),
    words: standing.words,
    tone: standing.tone,
    pulse: standing.pulse === true,
    yours: standing.yours === true,
    fact: standing.fact,
    crew: crew === null || crew.total === 0 ? null : { done: crew.done, total: crew.total },
  };
}
