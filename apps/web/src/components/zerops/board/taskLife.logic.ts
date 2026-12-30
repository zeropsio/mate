/**
 * A Board task's life, as every surface that draws it says it — its card in a conversation, its
 * row on the Board, its opened panel's head: its phase, the card's ladder (`workLine`),
 * where it stands in words and their ink, whether
 * work runs there now, whether it waits on the reader, its one fact and its crew's count. One
 * answer: the surfaces only lay it out; who leads it is the Board's row's lead (`rowLead`).
 */
import { crewPiecesCounted } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import type { CrewOnTask } from "@t3tools/client-runtime/zerops/crew/crews";
import { crewOnTaskWords } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  DROPPED_WORD,
  FAILED_WORD,
  NEEDS_YOU_WORD,
  STOPPED_WORD,
  WORK_CARD_WORDS,
  WORK_ENDED_WORD,
  WORK_PHASE,
  WORK_PHASE_WORDS,
  type WorkStop,
} from "@t3tools/client-runtime/zerops/phaseWords";
import type { DraftMark } from "@t3tools/client-runtime/data/projections/work";
import { workLine } from "@t3tools/client-runtime/zerops/work/workLadder";
import { mateStoppedWords } from "@t3tools/client-runtime/zerops/mateWord";
import { listWords } from "@t3tools/shared/listWords";
import type { TaskStatus } from "~/zerops/taskStatus";
import { pullRequestName } from "~/zerops/automatedMate.logic";
import type { BoardOrigin, BoardRow } from "../projectAutomation/taskBoard.logic";

/** A stop of a piece of work's line: what it is, and its name, its lane's heading. */
type WorkLineStops = ReturnType<typeof workLine>["stops"];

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
type TaskLifeTone = "neutral" | "danger";

/**
 * A proposal its Mate made in a conversation, before the Board holds it: still asked, its put
 * under way, refused by HQ, put off (Not now), or closed by its Mate.
 */
export type TaskProposal = "asking" | "putting" | "refused" | "declined" | "closed";

/** What of the Board's row a task's life reads. */
type TaskLifeRow = Pick<
  BoardRow,
  | "status"
  | "lane"
  | "work"
  | "reach"
  | "holder"
  | "position"
  | "briefQueued"
  | "stands"
  | "answered"
  | "linkedStanding"
  | "change"
  | "asks"
  | "need"
  | "broken"
  | "needs"
  | "origin"
  | "question"
  | "why"
  | "cost"
  | "crew"
  | "time"
  | "endedAt"
>;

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
  readonly tone: TaskLifeTone;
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

/** A person a piece of work waits on, not the reader: their user id for their face, where known, and their name. */
export interface WaitsOn {
  readonly userId: string | null;
  readonly name: string;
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

/** "2nd", "3rd", "11th", "21st". */
function ordinal(place: number): string {
  const tens = place % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][place % 10] ?? "th");
  return `${String(place)}${suffix}`;
}

const quoted = (title: string | null) => (title === null ? "a task that ended" : `“${title}”`);

/**
 * Who holds a piece of work, as words name them: a pool Mate, or a person ("you" for the reader)
 * and the Mate they hold it in, where known — a task's holder, or whoever holds a change's move.
 */
export type NamedHolder =
  | { readonly kind: "pool"; readonly name: string | null }
  | { readonly kind: "person"; readonly name: string; readonly mate: string | null };

/** Who has it, in a line's words: "your Lark", "Rhea’s Moss", "Sol", "you"; `null`: nobody. */
function whose(holder: NamedHolder | null, name: string | null): string | null {
  if (holder === null) return null;
  if (holder.kind === "pool") return name ?? holder.name;
  const mate = name ?? holder.mate;
  if (mate === null) return holder.name === "you" ? "you" : holder.name;
  return holder.name === "you" ? `your ${mate}` : `${holder.name}’s ${mate}`;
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

const capital = (said: string): string => said.charAt(0).toUpperCase() + said.slice(1);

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

/** A cost worth saying: a pool Mate's report, never "—". */
const spentSoFar = (cost: string): string | null =>
  cost === "" || cost === "—" ? null : `${cost} spent so far`;

interface Standing {
  readonly words: string;
  /** Its line's tone; absent where it stands in its stop's phase ink. */
  readonly tone?: TaskLifeTone;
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

/** Where a task the Board holds stands. */
function standingOf(
  row: TaskLifeRow,
  holder: string | null,
  mood: TaskLifeInput["mood"],
  stage: TaskLifeInput["stage"],
  crewOn: CrewOnTask | null,
  card?: TaskLifeInput["card"],
  forMate: string | null = null,
  stopped = false,
): Standing {
  const change = row.change?.said ?? null;
  // Merged: its change, and where it stands on Stage; a failed Stage build in the failure's ink.
  const merged = (fact: string | null): Pick<Standing, "fact" | "tone"> =>
    stage === null || stage === undefined
      ? { fact, tone: "neutral" }
      : {
          fact: change === null ? stage.words : `${change} · ${stage.words}`,
          tone: stage.failed ? "danger" : "neutral",
        };
  const name = holder ?? (row.holder?.kind === "pool" ? row.holder.name : row.holder?.mate) ?? null;
  const mate = name ?? "Its Mate";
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
      return {
        ...(row.stands === undefined
          ? {}
          : { standing: row.stands.label, reason: row.stands.line, stuck: !row.stands.moving }),
        words:
          forMate === null
            ? (place ?? "On the Board")
            : place === null
              ? `On ${forMate}’s Board`
              : `${place} for ${forMate}`,
        tone: "neutral",
        fact: row.origin.full === "" ? null : row.origin.full,
      };
    }
    case "waiting": {
      // Whom it waits on is HQ's to say (`asks`): never the reader in words where HQ does not.
      const yours = row.asks === "you";
      const putBy = row.origin.putBy;
      const whom =
        putBy === null || putBy === "you"
          ? { userId: null, name: A_PERSON }
          : { userId: row.origin.putter, name: putBy };
      return {
        words: yours ? NEEDS_YOU_WORD : WORK_CARD_WORDS.waitsOn(whom.name),
        tone: "neutral",
        yours,
        waiting: true,
        ...(yours ? {} : { waitsOn: whom }),
        fact: row.question === null ? null : `${mate} asks: ${row.question}`,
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
      return { words: "Stopping", tone: "neutral", fact: null };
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
      // HQ knows why its Mate has not begun it: its own words, in place of Up next.
      if (row.stands !== undefined)
        return {
          words: row.stands.label,
          tone: row.stands.tone === "danger" ? "danger" : "neutral",
          standing: true,
          fact: row.stands.line,
          reason: row.stands.line,
          stuck: !row.stands.moving,
        };
      if (row.briefQueued)
        return {
          words: WORK_CARD_WORDS.upNext,
          tone: "neutral",
          standing: true,
          fact: `${capital(whose(row.holder, holder) ?? mate)} starts it after what it is on`,
        };
      // A pool Mate's work is the Board's to say; a person's Mate's, its face's in the menu.
      const atWork = row.holder?.kind === "pool" ? row.status === "working" : mood === "working";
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
      return { words: FAILED_WORD, tone: "danger", fact: row.why, reason: row.why, stuck: true };
    case "stopped":
      return { words: STOPPED_WORD, tone: "neutral", fact: row.why };
  }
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
/** The queue position that goes next. */
const NEXT_POSITION = 1;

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
  const standing = standingOf(
    row,
    input.holder,
    input.mood,
    input.stage,
    input.crewOn ?? null,
    input.card,
    input.forMate ?? null,
    input.stopped === true,
  );
  const crew = row.crew;
  const line = workLine(row.work, row.reach);
  return {
    ...line,
    phase: WORK_PHASE[row.work],
    outcome: row.work === "ended" ? taskOutcome(row.status, row.why, row.time, row.endedAt) : null,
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
