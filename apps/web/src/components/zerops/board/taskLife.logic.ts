/**
 * A Board task's life, as every surface that draws it says it — its card in a conversation, its
 * row on the Board, its opened panel's head: its phase, the card's ladder (`workLine`),
 * where it stands in words and their ink, whether
 * work runs there now, whether it waits on the reader, its one fact and its crew's count. One
 * answer: the surfaces only lay it out; who leads it is the Board's row's lead (`rowLead`).
 */
import { crewPiecesCounted } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import type { CrewOnTask } from "@t3tools/client-runtime/zerops/crew/crews";
import {
  DROPPED_WORD,
  STOPPED_WORD,
  WORK_ENDED_WORD,
  WORK_PHASE,
  type WorkStop,
} from "@t3tools/client-runtime/zerops/phaseWords";
import type { DraftMark } from "@t3tools/client-runtime/data/projections/work";
import {
  capital,
  taskStanding,
  whose,
  type NamedHolder,
  type StandingTask,
  type TaskTone,
  type WaitsOn,
} from "@t3tools/client-runtime/zerops/work/taskStanding";
import { workLine } from "@t3tools/client-runtime/zerops/work/workLadder";
import type { TaskStatus } from "~/zerops/taskStatus";
import { pullRequestName } from "~/zerops/automatedMate.logic";
import type { BoardOrigin, BoardRow } from "../projectAutomation/taskBoard.logic";

/** A stop of a piece of work's line: what it is, and its name, its lane's heading. */
type WorkLineStops = ReturnType<typeof workLine>["stops"];

/**
 * A proposal its Mate made in a conversation, before the Board holds it: still asked, its put
 * under way, refused by HQ, put off (Not now), or closed by its Mate.
 */
export type TaskProposal = "asking" | "putting" | "refused" | "declined" | "closed";

/** What of the Board's row a task's life reads. */
type TaskLifeRow = StandingTask & Pick<BoardRow, "work" | "reach" | "crew" | "time" | "endedAt">;

export interface TaskLifeInput {
  /** A proposal not on the Board yet; `null` once it was put. */
  readonly proposal: TaskProposal | null;
  /** The Mate another Mate proposed it for (the Chief's), by name: its words say whom it is for. */
  readonly forMate?: string | null | undefined;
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
  /**
   * The crew of its Mate that holds it, where the reader reads that Mate's crews (`crewOnTask`):
   * its words then name the crew and what it waits on, or the crew it is up next behind.
   */
  readonly crewOn?: CrewOnTask | null | undefined;
  /**
   * Where its change's card stands (`draftMark`): up for review, it says the card's word, where the
   * card says one, in place of its step's.
   */
  readonly card?: Pick<DraftMark, "word" | "tone"> | undefined;
  /**
   * The Mate it is for or held by is stopped (`matesStopped`): its line says so in place of its
   * place in that Mate's line or its work there, which nothing moves until the Mate starts.
   */
  readonly stopped?: boolean | undefined;
}

export interface TaskLife {
  /** Its change ladder, through Merged or Live. */
  readonly stops: WorkLineStops;
  /** The lit stop, or -1 before work starts. */
  readonly at: number;
  readonly phase: WorkStop | null;
  readonly outcome: TaskOutcome | null;
  readonly words: string;
  readonly tone: TaskTone;
  /** Its Mate works on it now: the lit stop breathes. */
  readonly pulse: boolean;
  /** It waits on the reader: their answer, their need dropped. Its words stand out. */
  readonly yours: boolean;
  /** It waits on a person's answer or move, the reader's or someone else's: its words say whose. */
  readonly waiting: boolean;
  /** Whom it waits on where that is someone other than the reader, for their face; `null`: nobody else. */
  readonly waitsOn: WaitsOn | null;
  /**
   * Where its work stands in its card's own words, where it has a work its lane's name does not
   * already say (Ready to accept, Ready to merge, Up next); `null` otherwise.
   */
  readonly standing: string | null;
  /** The one fact under its words, said on demand; `null`: none. */
  readonly fact: string | null;
  /** The sentence that stands with its words, never on demand alone: why it failed or has not begun. */
  readonly reason: string | null;
  /** Whether it will not go on by itself: its row says the reason beside its words. */
  readonly stuck: boolean;
  /** Its crew's count of pieces, where its Mate's crew told HQ one. */
  readonly crew: { readonly done: number; readonly total: number } | null;
}

export interface TaskOutcome {
  readonly glyph: "done" | "stopped";
  readonly word: string;
  readonly reason: string | null;
  readonly time: string;
  readonly at?: string | undefined;
}

/** Finished, stopped and dropped work use the outcome on every task surface. */
function taskOutcome(
  status: TaskStatus,
  reason: string | null,
  time: string,
  at?: string,
): TaskOutcome | null {
  switch (status) {
    case "done":
      return { glyph: "done", word: WORK_ENDED_WORD, reason, time, at };
    case "stopped":
      return { glyph: "stopped", word: STOPPED_WORD, reason, time, at };
    case "closed":
      return { glyph: "stopped", word: DROPPED_WORD, reason, time, at };
    default:
      return null;
  }
}

/**
 * Who holds a piece of work, as the lead of its row names it on hover and its panel says it: "With
 * your Lark", "With Rhea’s Moss", "With Sol", "With you"; `null`: nobody. `name` is its Mate's
 * face's name, where known.
 */
export function holderWords(holder: NamedHolder | null, name: string | null): string | null {
  const who = whose(holder, name);
  return who === null ? null : `With ${who}`;
}

/**
 * What a piece of work's sheet says under its stops, in words, each fact a gap apart: who holds
 * it, its change in Mate, that change's pull request on GitHub, and who put its task.
 */
export interface SheetFacts {
  /**
   * Who holds it: its Mate by name ("Your Lark", "Rhea’s Moss", "Sol"), or the crew that builds it
   * by the crew's; pressed, its conversation (`opens`), where it has one. `null`: nobody has it.
   */
  readonly holder: {
    readonly kind: "mate" | "crew";
    readonly words: string;
    /** Its Mate by its own name, as the press to its chat says it: "Lark"; whose, where unnamed. */
    readonly who: string;
    readonly opens: string | null;
  } | null;
  /** Its change in Mate, as its card tags it ("#20"); `null` where it made none. */
  readonly change: string | null;
  /** Its pull request on GitHub, linked out; `null` where it has none. */
  readonly pullRequest: { readonly label: string; readonly href: string } | null;
  /**
   * Who put its task on the Board, or the source it came from, by its mark and in words ("Put on
   * board by Rhea"); `null` for a change no task made, whose Mate made it.
   */
  readonly put: { readonly origin: BoardOrigin; readonly words: string } | null;
}

/** A pull request on GitHub as every sheet links it out: GitHub's name for it, and its page. */
export const pullRequestLink = (
  pullRequest: { readonly number: number; readonly url: string } | null,
): SheetFacts["pullRequest"] =>
  pullRequest === null ? null : { label: pullRequestName(pullRequest), href: pullRequest.url };

/** The work a sheet is of: a Board task, by its row, or a change in Mate no task made. */
export type SheetSubject =
  | {
      readonly kind: "task";
      readonly row: Pick<BoardRow, "holder" | "change" | "pullRequest" | "origin" | "route">;
    }
  | {
      readonly kind: "change";
      readonly number: number;
      readonly pullRequest: { readonly number: number; readonly url: string } | null;
      /**
       * Whose Mate made it, by the name the reader's members know them by ("you": the reader);
       * `null` where nobody is named, and its Mate is named alone.
       */
      readonly owner: string | null;
    };

/**
 * A sheet's facts (`SheetFacts`), a task's and a change's alike, with the name its Mate's face goes
 * by (`mate`) and the crew that builds it (`crew`), where known. A task's change is its change in
 * Mate, its pull request beside it; a change no task made is its Mate's, named as whose it is. A
 * task names where it came from only where that was outside the team (an issue, a channel, a
 * webhook): the person who put it stands in the sheet's title row (`taskAsker`).
 */
export function sheetFacts(
  subject: SheetSubject,
  names: { readonly mate: string | null; readonly crew: string | null },
): SheetFacts {
  const holding = (holder: NamedHolder | null, opens: string | null): SheetFacts["holder"] => {
    if (holder === null) return null;
    const words = whose(holder, names.mate) ?? "its Mate";
    // A Mate is a colleague, named alone where its chat is pressed; whose it is, only where unnamed.
    const who = names.mate ?? (holder.kind === "pool" ? holder.name : holder.mate) ?? words;
    return names.crew === null
      ? { kind: "mate", words: capital(words), who, opens }
      : { kind: "crew", words: names.crew, who, opens };
  };
  if (subject.kind === "change") {
    const { owner } = subject;
    return {
      holder: holding(
        owner === null ? { kind: "pool", name: null } : { kind: "person", name: owner, mate: null },
        null,
      ),
      change: `#${String(subject.number)}`,
      pullRequest: pullRequestLink(subject.pullRequest),
      put: null,
    };
  }
  const { row } = subject;
  return {
    holder: holding(row.holder, row.route),
    change: row.change?.work === undefined ? null : row.change.said,
    pullRequest: row.pullRequest,
    put: row.origin.putBy === null ? { origin: row.origin, words: row.origin.full } : null,
  };
}

/**
 * The person who put a task on the Board, as its sheet's title row names them beside their face:
 * "You", their name, or "Someone"; `null` where a source outside the team sent it.
 */
export function taskAsker(
  origin: Pick<BoardOrigin, "putBy" | "putter">,
): { readonly userId: string | null; readonly named: string; readonly words: string } | null {
  const { putBy, putter } = origin;
  return putBy === null ? null : { userId: putter, named: putBy, words: capital(putBy) };
}

/**
 * The path a task's sheet stands while no steps of its work are known, as its card draws its line
 * (`workLine`): none for ended work, whose outcome stands in its place; else lit at its first stop
 * once a Mate has it, unlit before.
 */
export function taskSheetPath(
  life: Pick<TaskLife, "stops" | "at">,
): { readonly at: 0 | null } | null {
  if (life.stops.length === 0) return null;
  return { at: life.at < 0 ? null : 0 };
}

/**
 * A plan's task as its card's row says it: while it waits for other tasks, what it waits for in
 * the plan's own numbers (`after`, "After task 1") in place of the general words, so the row says
 * its wait once; otherwise its life as it is.
 */
export function planTaskLife(
  life: TaskLife,
  after: string | null,
  row: Pick<BoardRow, "status" | "broken">,
): TaskLife {
  return after === null || row.status !== "held" || row.broken.length > 0
    ? life
    : { ...life, words: after, standing: after };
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
    const said = proposal === null ? "On the Board" : PROPOSAL_WORDS[proposal];
    const words =
      input.forMate == null ||
      (proposal !== "asking" && proposal !== "putting" && proposal !== "refused")
        ? said
        : `For ${input.forMate}, not on the Board yet`;
    return {
      // Before the Board holds it HQ has said nothing of its reach: its line has no Live stop.
      ...workLine("notStarted", undefined),
      phase: 0,
      outcome: null,
      words,
      tone: "neutral",
      pulse: false,
      yours: false,
      waiting: false,
      waitsOn: null,
      standing: null,
      fact: null,
      reason: null,
      stuck: false,
      crew: null,
    };
  }
  const standing = taskStanding(row, input);
  const crew = row.crew;
  const line = workLine(row.work, row.reach);
  return {
    ...line,
    phase: WORK_PHASE[row.work],
    outcome:
      // A failed task whose Try again waits has not ended: HQ says what for.
      row.work === "ended" && !(row.status === "failed" && row.stands !== undefined)
        ? taskOutcome(
            row.status,
            row.status === "stopped" ? standing.fact : row.why,
            row.time,
            row.endedAt,
          )
        : null,
    words: standing.words,
    tone: standing.tone ?? "neutral",
    pulse: standing.pulse === true,
    yours: standing.yours === true,
    waiting: standing.waiting === true,
    waitsOn: standing.waitsOn ?? null,
    standing:
      standing.standing === undefined
        ? null
        : standing.standing === true
          ? standing.words
          : standing.standing,
    fact: standing.fact,
    reason: standing.reason ?? null,
    stuck: standing.stuck === true,
    crew: crew === null ? null : crewPiecesCounted(crew.done, crew.total),
  };
}

/** Where a task stands in one line of words: its label, and why where it will not go on by itself. */
export function taskLabel(life: Pick<TaskLife, "words" | "standing" | "stuck" | "reason">): string {
  const said = life.standing ?? life.words;
  return life.stuck && life.reason !== null ? `${said} · ${life.reason}` : said;
}
