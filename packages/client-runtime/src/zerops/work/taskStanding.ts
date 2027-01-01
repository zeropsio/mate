/**
 * Where a Board task stands, as its row, its cards in a conversation, its project's card, its sheet
 * and Usage say it. One classifier (`taskStanding`); the places differ only in how they lay it out.
 */
import { listWords } from "@t3tools/shared/listWords";
import type { Says } from "@t3tools/shared/says";

import type { CrewOnTask } from "../crew/crews.ts";
import { crewOnTaskWords } from "../crew/phrases.ts";
import { mateStoppedWords } from "../mateWord.ts";
import type { WorkStanding } from "./workCard.ts";
import {
  DROPPED_WORD,
  FAILED_WORD,
  NEEDS_YOU_WORD,
  STOPPED_WORD,
  WORK_CARD_WORDS,
  WORK_ENDED_WORD,
  WORK_PHASE_WORDS,
  type WorkState,
} from "../phaseWords.ts";
import type { TaskStatus } from "./taskWork.ts";

/** Whom a wait names where HQ names nobody. */
const A_PERSON = "a person";

/**
 * A held task's wait while the tasks it needs still run, by their real count: its sheet's words
 * ("Waits for a task", "Waits for 2 tasks"), and its row's, which name the one it waits for
 * ("After “Set up the database”") or count them ("After 2 tasks").
 */
function heldWords(waiting: ReadonlyArray<{ readonly title: string | null }>): {
  readonly words: string;
  readonly row: string;
} {
  const [only] = waiting;
  if (waiting.length === 1 && only !== undefined)
    return { words: "Waits for a task", row: `After ${quoted(only.title)}` };
  if (waiting.length === 0) return { words: "Waits for other tasks", row: "Waits for other tasks" };
  const count = `${String(waiting.length)} tasks`;
  return { words: `Waits for ${count}`, row: `After ${count}` };
}

/**
 * A task from outside the team, held for approval: to an Owner or Admin HQ asks (`approve`), theirs
 * to accept or dismiss; to anyone else, its wait.
 */
export const APPROVAL_WORDS = {
  yours: "Waits on you to approve",
  others: "Waits for approval",
} as const;

/**
 * What a task's line says over its stop's phase ink (`StopsTone`): red where it failed; otherwise
 * its stop wears its phase ink, also where it waits on the reader (its words say that).
 */
export type TaskTone = "neutral" | "danger";

/** A person a piece of work waits on, not the reader: their user id for their face, where known, and their name. */
export interface WaitsOn {
  readonly userId: string | null;
  readonly name: string;
}

/** "2nd", "3rd", "11th", "21st". */
function ordinal(place: number): string {
  const tens = place % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][place % 10] ?? "th");
  return `${String(place)}${suffix}`;
}

/** “Set up the database”, or “a task that ended” where the read no longer holds it. */
export const quoted = (title: string | null) =>
  title === null ? "a task that ended" : `“${title}”`;

/**
 * Who holds a piece of work, as words name them: a pool Mate, or a person ("you" for the reader)
 * and the Mate they hold it in, where known — a task's holder, or whoever holds a change's move.
 */
export type NamedHolder =
  | { readonly kind: "pool"; readonly name: string | null }
  | { readonly kind: "person"; readonly name: string; readonly mate: string | null };

/** Who has it, in a line's words: "your Lark", "Rhea’s Moss", "Sol", "you"; `null`: nobody. */
export function whose(holder: NamedHolder | null, name: string | null): string | null {
  if (holder === null) return null;
  if (holder.kind === "pool") return name ?? holder.name;
  const mate = name ?? holder.mate;
  if (mate === null) return holder.name === "you" ? "you" : holder.name;
  return holder.name === "you" ? `your ${mate}` : `${holder.name}’s ${mate}`;
}

export const capital = (said: string): string => said.charAt(0).toUpperCase() + said.slice(1);

/** The queue position that goes next. */
const NEXT_POSITION = 1;

/** What of a task its standing is read from. */
export interface StandingTask {
  readonly status: TaskStatus;
  /** HQ's own words of where it stands (`taskSays`); absent: it said none that hold now. */
  readonly stands?: Says | undefined;
  /** Its brief waits behind the turn its Mate is on. */
  readonly briefQueued: boolean;
  readonly position: number | null;
  readonly holder:
    | { readonly kind: "pool"; readonly name: string | null }
    | {
        readonly kind: "person";
        readonly name: string;
        readonly mate: string | null;
        readonly userId: string;
      }
    | null;
  /** Its Mate replied without a change. */
  readonly answered: boolean;
  /** Where its selected Work stands, up for review. */
  readonly linkedStanding?: WorkState | undefined;
  readonly change: { readonly said: string } | null;
  readonly asks: string | null;
  readonly need?: string | undefined;
  readonly needs: ReadonlyArray<{ readonly title: string | null; readonly state: string }>;
  readonly broken: ReadonlyArray<{ readonly title: string | null }>;
  readonly origin: {
    readonly putBy: string | null;
    readonly putter: string | null;
    readonly full: string;
  };
  readonly question: string | null;
  readonly response?: { readonly asked?: string | undefined } | undefined;
  /** What is repaired before it can be tried again; `asked`: by whom, where the reader cannot. */
  readonly repair?: { readonly asked?: string | undefined } | undefined;
  readonly why: string | null;
  readonly cost: string;
  readonly crew: {
    readonly state: "working" | "waiting" | "paused" | "finished" | "stopped";
  } | null;
}

/** What the task's Mate, its crew and its change answer of it, beside HQ's record. */
export interface TaskStandingFacts {
  /** The name the Mate that has it goes by; `null`: none is known. */
  readonly holder: string | null;
  /** What the Mate that has it does, as the reader's menu draws it; `null`: the menu has none. */
  readonly mood: "working" | "needs" | "idle" | null;
  readonly stage?: { readonly words: string; readonly failed: boolean } | null | undefined;
  readonly crewOn?: CrewOnTask | null | undefined;
  /** Its change's card: its short word while it is open, and its ink. */
  readonly card?:
    | { readonly word?: string | undefined; readonly tone: WorkStanding["tone"] }
    | undefined;
  readonly forMate?: string | null | undefined;
  readonly stopped?: boolean | undefined;
}

/** The states whose own order of answers places HQ's words: elsewhere they are said first. */
const OWN_ORDER: ReadonlySet<TaskStatus> = new Set([
  "queued",
  "waiting",
  "stopping",
  "taken",
  "working",
  "stopped",
]);

const saysStanding = (says: Says, asked?: string): TaskStanding => ({
  words: says.label,
  tone: says.tone === "danger" ? "danger" : "neutral",
  standing: true,
  fact: says.line,
  // Who can end what it waits for, to a reader who cannot.
  reason: asked === undefined ? says.line : `${says.line} ${asked}`,
  stuck: !says.moving,
});

/** A cost worth saying: a pool Mate's report, never "—". */
const spentSoFar = (cost: string): string | null =>
  cost === "" || cost === "—" ? null : `${cost} spent so far`;

/** Where a task stands, said once for every place that draws it: a place lays it out and adds its own link, cost or time. */
export interface TaskStanding {
  readonly words: string;
  /** Its line's tone; absent where it stands in its stop's phase ink. */
  readonly tone?: TaskTone;
  readonly fact: string | null;
  readonly reason?: string | null;
  readonly stuck?: boolean;
  readonly pulse?: boolean;
  readonly yours?: boolean;
  readonly waiting?: boolean;
  readonly waitsOn?: WaitsOn;
  /**
   * Its words say where its work stands, as its card says it (`TaskLife.standing`); a string where
   * its row says it in other words than its sheet.
   */
  readonly standing?: true | string;
}

/** Why it failed, and who can repair it or try it again where the reader cannot. */
function failedReason(row: Pick<StandingTask, "why" | "response" | "repair">): string | null {
  const { asked } = row.repair ?? row.response ?? {};
  if (asked === undefined) return row.why;
  if (!row.why) return asked;
  return `${row.why}${/[.!?]$/.test(row.why) ? "" : "."} ${asked}`;
}

/**
 * The one reading of where a task stands: its label, its sentence, its tone and whether it moves.
 * HQ's own words (`stands`) are said as they came, also those this version does not know; the
 * selected Work, the crew and the change give their answers where the task has one.
 */
export function taskStanding(row: StandingTask, facts: TaskStandingFacts): TaskStanding {
  const { holder, mood, stage, card } = facts;
  const crewOn = facts.crewOn ?? null;
  const forMate = facts.forMate ?? null;
  const stopped = facts.stopped === true;
  const change = row.change?.said ?? null;
  // Merged: its change, and where it stands on Stage; a failed Stage build in the failure's ink.
  const merged = (fact: string | null): Pick<TaskStanding, "fact" | "tone"> =>
    stage === null || stage === undefined
      ? { fact, tone: "neutral" }
      : {
          fact: change === null ? stage.words : `${change} · ${stage.words}`,
          tone: stage.failed ? "danger" : "neutral",
        };
  const name = holder ?? (row.holder?.kind === "pool" ? row.holder.name : row.holder?.mate) ?? null;
  const mate = name ?? "Its Mate";
  if (row.stands !== undefined && !OWN_ORDER.has(row.status))
    return saysStanding(row.stands, row.repair?.asked);
  switch (row.status) {
    case "held": {
      if (row.broken.length > 0) {
        const yours = row.origin.putBy === "you";
        const broke = row.broken.map((need) => quoted(need.title));
        const whom = { userId: row.origin.putter, name: row.origin.putBy ?? A_PERSON };
        return {
          words: yours ? NEEDS_YOU_WORD : WORK_CARD_WORDS.waitsOn(whom.name),
          tone: "neutral",
          yours,
          waiting: true,
          ...(yours ? {} : { waitsOn: whom }),
          fact: `${capital(listWords(broke))} ended before it`,
        };
      }
      const waiting = row.needs.filter((need) => need.state === "waiting");
      const held = heldWords(waiting);
      return {
        words: held.words,
        tone: "neutral",
        standing: held.row,
        fact:
          waiting.length === 0
            ? null
            : `After ${listWords(waiting.map((need) => quoted(need.title)))}`,
      };
    }
    case "approval": {
      const yours = row.need === "approve";
      return {
        words: yours ? APPROVAL_WORDS.yours : APPROVAL_WORDS.others,
        tone: "neutral",
        yours,
        waiting: yours,
        fact: row.origin.full === "" ? null : row.origin.full,
      };
    }
    case "queued": {
      if (stopped)
        return {
          words: mateStoppedWords(forMate ?? mate),
          tone: "neutral",
          fact: row.origin.full === "" ? null : row.origin.full,
        };
      // Put for another Mate (the Chief's), its line says whose Board it waits on.
      const place =
        row.position === null
          ? null
          : row.position === NEXT_POSITION
            ? "Next in line"
            : `${ordinal(row.position)} in line`;
      const origin = row.origin.full === "" ? null : row.origin.full;
      return {
        ...(row.stands === undefined
          ? { tone: "neutral" as const }
          : { ...saysStanding(row.stands), standing: row.stands.label }),
        words:
          forMate === null
            ? (place ?? "On the Board")
            : place === null
              ? `On ${forMate}’s Board`
              : `${place} for ${forMate}`,
        fact: origin,
      };
    }
    case "waiting": {
      // Whom it waits on is HQ's to say (`asks`): never the reader in words where HQ does not.
      if (row.stands !== undefined && row.stands.word !== "asks") return saysStanding(row.stands);
      const yours = row.asks === "you";
      const putBy = row.origin.putBy;
      const whom =
        putBy === null || putBy === "you"
          ? { userId: null, name: A_PERSON }
          : { userId: row.origin.putter, name: putBy };
      return {
        words: yours
          ? NEEDS_YOU_WORD
          : whom.userId === null && row.stands !== undefined
            ? row.stands.label
            : WORK_CARD_WORDS.waitsOn(whom.name),
        tone: "neutral",
        yours,
        waiting: true,
        ...(yours ? {} : { waitsOn: whom }),
        ...(yours || row.response?.asked === undefined ? {} : { standing: row.response.asked }),
        fact: row.question === null ? (row.stands?.line ?? null) : `${mate} asks: ${row.question}`,
      };
    }
    case "review":
      // Checked, it reads Ready to merge only to whom HQ asks to merge it; to anyone else, its stop.
      if (card?.word !== undefined)
        return {
          words: card.word,
          tone: card.tone === "failed" ? "danger" : "neutral",
          fact: change,
          standing: true,
        };
      return row.linkedStanding !== "checked"
        ? { words: WORK_CARD_WORDS.readyToAccept, tone: "neutral", fact: change, standing: true }
        : row.need === "merge"
          ? { words: WORK_CARD_WORDS.readyToMerge, fact: change, standing: true }
          : { words: WORK_PHASE_WORDS[2], fact: change };
    case "stopping":
      return {
        words: row.stands?.label ?? "Stopping",
        tone: "neutral",
        fact: row.stands?.line ?? null,
      };
    case "starting":
      return { words: `${mate} is starting`, tone: "neutral", pulse: true, fact: null };
    case "taken":
    case "working": {
      // Its Mate replied without a change, and neither it nor its crew is at it
      // (HQ asks its taker `mark-done`): Mark done, or asking it again, is the reader's next step.
      if (row.answered) {
        const yours = row.asks === "you";
        return {
          words: WORK_CARD_WORDS.replied,
          tone: "neutral",
          standing: true,
          yours,
          waiting: yours,
          fact: WORK_CARD_WORDS.repliedBy(mate),
        };
      }
      // Its Mate stopped, neither it nor its crew is at it, nor takes it up next, until it starts.
      if (stopped) return { words: mateStoppedWords(mate), tone: "neutral", fact: null };
      // A crew of the reader's Mate holds it: the row names that crew and where it stands, its
      // wait on the reader read from HQ's word of the run (`row.crew`), as Needs you reads it.
      if (crewOn?.kind === "up-next")
        return {
          words: crewOnTaskWords(crewOn),
          tone: "neutral",
          standing: true,
          fact: null,
        };
      const named =
        crewOn?.kind === "works" ? { words: crewOnTaskWords(crewOn), standing: true as const } : {};
      const crew = row.crew;
      if (crew === null && crewOn?.kind === "works")
        return {
          words: crewOnTaskWords(crewOn),
          tone: "neutral",
          pulse: true,
          standing: true,
          fact: null,
        };
      if (crew !== null) {
        const taker = row.holder?.kind === "person" ? row.holder.name : null;
        switch (crew.state) {
          case "working":
            return { words: "Crew at work", tone: "neutral", pulse: true, fact: null, ...named };
          case "waiting":
            return taker === "you"
              ? {
                  // Its row says the wait, never "No Draft yet" under its mark; the act itself
                  // where the reader reads the crew (`named`: "Signup crew · Accept Wren's plan").
                  words: NEEDS_YOU_WORD,
                  tone: "neutral",
                  standing: true,
                  yours: true,
                  waiting: true,
                  fact: "Its crew waits on your answer",
                  ...named,
                }
              : {
                  words: WORK_CARD_WORDS.waitsOn(taker ?? A_PERSON),
                  tone: "neutral",
                  waiting: true,
                  waitsOn: {
                    userId: row.holder?.kind === "person" ? row.holder.userId : null,
                    name: taker ?? A_PERSON,
                  },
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
      // A pool Mate's work is the Board's to say; a person's Mate's, its face's in the menu.
      const atWork = row.holder?.kind === "pool" ? row.status === "working" : mood === "working";
      // HQ knows why its Mate has not begun it: its own words, in place of Up next.
      if (row.stands !== undefined)
        return {
          ...saysStanding(row.stands),
          pulse: row.stands.moving && !row.briefQueued && atWork,
        };
      if (row.briefQueued)
        return {
          words: WORK_CARD_WORDS.upNext,
          tone: "neutral",
          standing: true,
          fact: `${capital(whose(row.holder, holder) ?? mate)} starts it after what it is on`,
        };
      if (atWork)
        return {
          words: `${mate} is at work`,
          tone: "neutral",
          pulse: true,
          fact: spentSoFar(row.cost),
        };
      const who = whose(row.holder, holder);
      return {
        words: who === null ? "Taken" : `With ${who}`,
        tone: "neutral",
        fact: null,
      };
    }
    case "unreleased":
      return {
        words: "Merged",
        ...merged(
          change === null
            ? "Goes live with the next release"
            : `${change} goes live with the next release`,
        ),
      };
    case "live":
      return { words: "Live", tone: "neutral", fact: change };
    case "merged":
    case "final":
      return { words: "Merged", ...merged(change) };
    case "closed":
      return { words: DROPPED_WORD, tone: "neutral", fact: row.why };
    case "done":
      return { words: WORK_ENDED_WORD, tone: "neutral", fact: null };
    case "failed":
      return {
        words: FAILED_WORD,
        tone: "danger",
        fact: row.why,
        reason: failedReason(row),
        stuck: true,
      };
    case "stopped":
      return {
        words: row.stands?.label ?? STOPPED_WORD,
        tone: "neutral",
        fact: row.stands?.line ?? row.why,
      };
  }
}
