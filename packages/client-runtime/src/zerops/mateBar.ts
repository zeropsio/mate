/**
 * What a Mate's app bar says, part by part: the tasks the Board's Backlog files, the Mate's work at
 * Drafts and Pull requests as the rows its popover lists (the open Work HQ lists as the Mate's, its
 * Drafts and its tasks with no Draft yet, its crew's run and builders' pieces included), the taken tasks waiting their turn
 * on it, its crews with their crewmates and each crew's line-up, the version
 * production runs, and the release waiting for production.
 *
 * Pure: the pill and its popovers draw this answer and compute none of it. A stop's count is the
 * number of its rows, and neither stands before the reads it comes from are whole.
 */
import { countWords } from "@t3tools/shared/listWords";
import type { CrewMemberKind, CrewTask, Crewmate, ThreadId } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { nextOnItsMate, type HqAppTask } from "@t3tools/shared/hqIntake";
import { changeWorkKey, taskWorkKey, type HqWorkAsk, type HqWorkRow } from "@t3tools/shared/hqWork";

import { mateCrews, type CrewFaceState, type MateCrewsSeat } from "./crew/crewLineUp.ts";
import { LANE_WORDS, WORK_CARD_WORDS, type WorkStop } from "./phaseWords.ts";
import { carriedWords, type ReleaseCommits } from "./carriedWords.ts";
import { stageLacksSentence, type StageLacks } from "./stageLacks.ts";
import type { MergedGateState, MergedGateView } from "./work/mergedGate.ts";
import { taskNotStarted } from "./work/taskWork.ts";
import type { WorkStanding } from "./work/workCard.ts";
import {
  sameHold,
  workAskPress,
  workStep,
  type SharedHold,
  type WorkStepRow,
} from "./work/workStep.ts";
/** A step's ink names nobody: whether a task's row failed reads no name. */
const STEP_READER = { mateName: "", userId: undefined, person: () => undefined };

/**
 * The stop a Mate's own work stands at in its work list, as the Board's lanes file it: taken and
 * waiting its turn (0, Backlog), Draft (1), Pull request (2), main (3), Production (4). The pill
 * counts the two it works at, Drafts and Pull requests.
 */
export type BarStop = WorkStop;

/** A task of the application as the bar reads it. */
export type MateBarTask = Pick<
  HqAppTask,
  "id" | "title" | "state" | "startedAt" | "taker" | "change" | "work" | "progress"
>;

/**
 * One of the application's open Works as HQ holds it (`app-work`'s Drafts and Pull requests
 * rows): its stop is its state, `mate` the Mate it belongs to; a task's row fails as its step says (`workStep`), a Draft's as its card's mark does
 * (`MateBarInput.marks`).
 */
export type MateBarHqWork = WorkStepRow &
  Pick<HqWorkRow, "task" | "change" | "title"> & {
    readonly state: HqWorkRow["state"] | "unknown";
  };

/** A crewmate in its seat, as the crews' popover and a work's row draw it. */
export interface MateBarSeat {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  readonly kind: CrewMemberKind;
  /** It works now, or its copy is being made: a spinner in its face's corner. */
  readonly working: boolean;
  /** Something of it waits on the reader: its face wears the asking mood, and never folds away. */
  readonly asks: boolean;
  /**
   * Its conversation in the crew this face stands for: a crewmate seated in several crews talks in
   * one conversation per seat. `null` before its first turn there.
   */
  readonly chat: ThreadId | null;
}

/** What one of the Mate's crews does now, in the Crew tab's terms. */
export type MateBarCrewDoing =
  /** Its run works a task: the task's row in the Mate's work list says how far it is. */
  | {
      readonly kind: "at-work";
      readonly task: { readonly id: string | null; readonly title: string };
      /** The Draft its run works in, by number (`CrewRun.draft`); `null` for a run on main. */
      readonly draft: number | null;
    }
  /**
   * A task given to it waits until no other crew works: its task on the Board (`null`: the person's
   * request, which no task holds).
   */
  | { readonly kind: "up-next"; readonly taskId: string | null; readonly title: string }
  /** A builder's copy of the code is still being made. */
  | { readonly kind: "setting-up" }
  | { readonly kind: "free" };

/** One of the Mate's crews: its crewmates in their seats, each in its run's mood while at work. */
export interface MateBarCrewInput {
  readonly id: string;
  readonly name: string;
  readonly doing: MateBarCrewDoing;
  readonly seats: ReadonlyArray<MateBarSeat>;
  /** Its run's pieces in the Mate's code, of how many on its plan; absent before a plan. */
  readonly progress?: { readonly done: number; readonly total: number } | undefined;
  /** Its run is paused: nobody goes on by itself. */
  readonly paused?: true | undefined;
}

/**
 * A builder's own piece on its way to a Draft, or one an open Draft of the Mate's carries
 * (`builderPieces`), with the crew the builder sits in.
 */
export interface MateBarBuilderPiece {
  readonly task: Pick<CrewTask, "id" | "state" | "title">;
  readonly builder: Pick<Crewmate, "handle" | "displayName" | "tint" | "currentThreadId">;
  /** The Mate's open Draft that carries it: it stands as that Draft's row, never one of its own. */
  readonly draft?: { readonly number: number } | undefined;
}

/** A place of a project the person may stand on, or neither. */
export type BarHere = "mate" | "project" | null;

/**
 * How the head's Release button looks: at rest, a release to make, on its way, just live, nothing
 * merged that Production lacks (`current`), failed; a roll back on its way and just landed say
 * their own act.
 */
export type ReleaseButtonLook =
  | "rest"
  | "offered"
  | "releasing"
  | "rollingBack"
  | "released"
  | "rolledBack"
  | "current"
  | "failed";

/**
 * What the Release button opens: the release's card under it (with a `tag`, that release's own),
 * or the sheet of what has no card: a roll back to the release `tag` on its way, a first Put
 * live while it runs.
 */
export type ReleaseOpens =
  | { readonly kind: "card"; readonly tag?: string }
  | { readonly kind: "rollback"; readonly tag: string }
  | { readonly kind: "put-live" };

/**
 * What waits for a release, as the Release button marks it: merged changes the reader can release
 * now (`can`), or that wait for a release someone else makes; `count`: how many, `null` where the
 * number would mislead (none counted, or nobody can tell what Production has). Whether a change is
 * the reader's own is the card's to say (its rows and Yours filter), never this mark's.
 */
export interface ReleaseWaitMark {
  readonly can: boolean;
  readonly count: number | null;
  /** What waits where it is no change: commits pushed to `main` outside any. */
  readonly commits?: ReleaseCommits;
}

/** The head's Release button, as the Merged gate stands: its look, its sentence, what it opens. */
export interface MateBarRelease {
  readonly look: ReleaseButtonLook;
  readonly said: string;
  /** The gate's line under its sentence, where it has one. */
  readonly detail?: string;
  /** With nothing new to release: Production, and the version it runs since when. */
  readonly production?: MergedGateView["production"];
  readonly opens: ReleaseOpens;
  /** What waits for a release; `null`: nothing does, or a release runs (its look says it). */
  readonly waits: ReleaseWaitMark | null;
  /** Beside the word of a release that just landed: its version. */
  readonly version?: string;
}

const counted = (count: number): number | null => (count > 0 ? count : null);

const commitsOf = ({
  commits,
}: {
  readonly commits?: ReleaseCommits;
}): Pick<ReleaseWaitMark, "commits"> => (commits === undefined ? {} : { commits });

/**
 * The Release button for one state of the Merged gate, `view` as the gate draws it now; `null`
 * while HQ has said nothing of the application's releases. It is the application's release on
 * every bar, a Mate's conversation's included. With nothing merged that Production lacks it says
 * so: just live for a day, opening that release's card, then current, opening what Production
 * runs. A release that failed opens the one that waits now where the reader may make it, else the
 * failed one. A roll back (`rollbacks`: HQ's, by the tag each made, the release it goes back to)
 * says its own act: on its way it opens its own sheet, and just landed it says where it went back to.
 */
export function mateBarRelease(
  gate: MergedGateState,
  view:
    | (Pick<MergedGateView, "head" | "tone"> &
        Partial<Pick<MergedGateView, "detail" | "production">>)
    | null,
  rollbacks: Readonly<Record<string, string>>,
): MateBarRelease | null {
  if (view === null) return null;
  const detail = view.detail == null ? {} : { detail: view.detail };
  const says = { said: view.head, ...detail };
  const card = { kind: "card" } as const;
  switch (gate.g) {
    case "releasing": {
      const goesBackTo = rollbacks[gate.version];
      return goesBackTo === undefined
        ? { look: "releasing", ...says, opens: card, waits: null }
        : {
            look: "rollingBack",
            said: MATE_BAR_WORDS.rollingBackTo(goesBackTo),
            ...detail,
            opens: { kind: "rollback", tag: goesBackTo },
            waits: null,
          };
    }
    case "failed":
      return {
        look: "failed",
        ...says,
        opens: gate.next === null ? { kind: "card", tag: gate.version } : card,
        // The changes it carried still wait: the count stays, the reader's where they may go again.
        waits:
          gate.count === 0 && gate.commits === undefined
            ? null
            : { can: gate.next !== null, count: counted(gate.count), ...commitsOf(gate) },
      };
    case "released": {
      // Just live for a day (the gate's own clock), and only a release that carried changes: a
      // first Production made from nothing merged is no news (a new project read "Released").
      const wentBackTo = rollbacks[gate.version];
      const production = view.production === undefined ? {} : { production: view.production };
      if (view.tone !== "ok" || (gate.count === 0 && wentBackTo === undefined))
        return { look: "current", ...says, ...production, opens: card, waits: null };
      return wentBackTo === undefined
        ? {
            look: "released",
            ...says,
            ...production,
            opens: { kind: "card", tag: gate.version },
            waits: null,
            version: gate.version,
          }
        : {
            look: "rolledBack",
            said: MATE_BAR_WORDS.rolledBackTo(wentBackTo),
            ...detail,
            opens: { kind: "card", tag: gate.version },
            waits: null,
          };
    }
    case "nothing":
      return { look: "current", ...says, opens: card, waits: null };
    case "ready":
      return {
        look: "offered",
        ...says,
        opens: card,
        waits: { can: true, count: counted(gate.count), ...commitsOf(gate) },
      };
    case "unknown":
      // Nobody can tell which merged changes Production has: a number would claim it.
      return { look: "offered", ...says, opens: card, waits: { can: true, count: null } };
    case "noProduction":
      // HQ's Put live verdict says the first release is the reader's, whatever the count; with
      // only the application's own setup merged it is an offer nobody's work waits on.
      if (gate.first.kind === "yours" && !gate.first.empty)
        return {
          look: "offered",
          ...says,
          opens: card,
          waits: { can: true, count: counted(gate.count) },
        };
      return {
        look: "rest",
        ...says,
        opens: card,
        waits: gate.count === 0 ? null : { can: false, count: gate.count },
      };
    case "noRelease":
    case "noReleaser":
      return {
        look: "rest",
        ...says,
        opens: card,
        waits: { can: false, count: counted(gate.count) },
      };
    default:
      return { look: "rest", ...says, opens: card, waits: null };
  }
}

/** The Board's count: the tasks its Backlog files (`taskNotStarted`); `null` until they are read. */
export function boardCount(
  tasks: ReadonlyArray<Parameters<typeof taskNotStarted>[0]> | null,
): number | null {
  return tasks === null ? null : tasks.filter((task) => taskNotStarted(task)).length;
}

export interface MateBarInput {
  readonly mateProjectId: string;
  /** The application's tasks; `null` until read. */
  readonly tasks: ReadonlyArray<MateBarTask> | null;
  /**
   * HQ's open Work of the application, Drafts and Pull requests; `null` until read. The rows HQ
   * lists as the Mate's are its own work, a Draft or a task with no Draft yet: the Mate's copies
   * and branches are never a row.
   */
  readonly openWork: ReadonlyArray<MateBarHqWork> | null;
  /**
   * What each work waits on the reader for, by Work key: Needs you's items of the application, so
   * a row waits exactly where Needs you lists it.
   */
  readonly asks: ReadonlyMap<string, Pick<HqWorkAsk, "kind">>;
  /**
   * Where each open Draft's card stands (`draftMarks`), by Work key: its row's stop, and the one
   * answer to whether it failed. One not yet marked stands at HQ's state and has not failed.
   */
  readonly marks?:
    | Readonly<
        Record<
          string,
          Pick<WorkStanding, "stop" | "tone"> & {
            readonly hold?: SharedHold | undefined;
          }
        >
      >
    | undefined;
  /**
   * HQ's landed Work of the application: what the next release carries (Merged) and what the
   * latest release brought live (Live). The rows HQ lists as the Mate's are its own. None until read.
   */
  readonly landedWork?: ReadonlyArray<MateBarHqWork> | null | undefined;
  /** Its builders' own pieces on their way to a Draft and those its open Drafts carry. */
  readonly builderWork: ReadonlyArray<MateBarBuilderPiece>;
  /** The Mate's crews in the order they were made; `null` until each one's feed is read. */
  readonly crews: ReadonlyArray<MateBarCrewInput> | null;
  /** The version production runs, as the Merged gate says it (`mergedGateRuns`); `null`: none named. */
  readonly live: string | null;
  /**
   * The Release button; `null` until the application's Merged gate is read. It is the project's,
   * so it stands on that read alone, never waiting on the Mate's own reads.
   */
  readonly release: MateBarRelease | null;
  /**
   * HQ sent changes of the application this build could not read, in the words every surface says
   * it (`unreadChangesWords`): the stops' counts are not whole. None where all were read.
   */
  readonly unread?: string | undefined;
}

/** Where a row of the Mate's popover goes when pressed. */
export type MateBarOpen =
  /** A Draft or change: its review. */
  | { readonly kind: "change"; readonly number: number }
  /** The run of the crew at work, in no Draft and for no Board task: its task's card, expanded. */
  | { readonly kind: "crew-run"; readonly crewId: string }
  /** A builder's own piece: its builder's conversation. */
  | { readonly kind: "piece"; readonly taskId: string }
  /** A task HQ holds as the Mate's Work with no Draft yet: the task on the Board. */
  | { readonly kind: "task"; readonly taskId: string };

/** The builder of its own piece, as its row's end draws it: its face, at work or not, and its name. */
export interface MateBarBuilder {
  readonly name: string;
  readonly tint: MateTintId;
  readonly working: boolean;
}

/**
 * A press a Draft's row sends: the change press HQ's ask of the reader names, in the word the
 * ask's every row wears (`workAskPress`): Accept, Accept and merge, Merge, Try again's Accept,
 * Check again.
 */
export interface MateBarAct {
  readonly press: "accept" | "accept-merge" | "merge" | "rebuild";
  readonly word: string;
}

const actOf = (ask: Pick<HqWorkAsk, "kind"> | undefined): MateBarAct | undefined =>
  ask === undefined ? undefined : workAskPress(ask.kind);

/** One work of the Mate's, as its popover lists it and its stop counts it. */
export interface MateBarRow {
  readonly key: string;
  readonly title: string;
  readonly stop: BarStop;
  /**
   * HQ asks the reader for its next step, or its crew's run asks them: their mark on its lead, and
   * no word of the act at its end. The mark says that it waits; its press opens what it asks.
   */
  readonly waits: boolean;
  /** The one press HQ asks of the reader for it, where its row can send it (`MateBarAct`). */
  readonly act?: MateBarAct | undefined;
  /** A task's row: where it stands, as its row on the Board says it (No Draft yet, Replied). */
  readonly word?: string | undefined;
  /** The crew's run works it: its row ends in the run, as the run's card counts it. */
  readonly crewRun?: true | undefined;
  readonly failed?: boolean | undefined;
  readonly number?: number | undefined;
  /**
   * What a row with no number is known by, the mark where a Draft's #N stands (`DraftlessName`):
   * its task on the Board, else the person's request.
   */
  readonly knownBy?: "task" | "request" | undefined;
  /** A builder's own piece: who builds it, at its row's end. */
  readonly builder?: MateBarBuilder | undefined;
  /** The list says what holds it once (`MateBar.hold`): its row keeps its mark, not the words. */
  readonly held?: true;
  /** Another Mate's work: that Mate, by its project id, as its row names it. */
  readonly mate?: string | undefined;
  readonly open: MateBarOpen;
}

/** One of the Mate's crews as the crews' popover draws it. */
export interface MateBarCrew {
  readonly id: string;
  readonly name: string;
  readonly doing: MateBarCrewDoing;
  /** Its crewmates in seat order (lead, builders, reviewers), each as it is in THIS crew. */
  readonly seats: ReadonlyArray<MateBarSeat>;
  /** Its run's pieces in the Mate's code, of how many on its plan; absent before a plan. */
  readonly progress?: { readonly done: number; readonly total: number } | undefined;
  /** Its run is paused: nobody goes on by itself. */
  readonly paused?: true | undefined;
  /** Its task as the Mate's work list draws it (`crewWork`); `null` while it has none. */
  readonly work: MateBarRow | null;
}

/** The Mate's crews in its top bar: each with its crewmates, and the crewmates together. */
export interface MateBarCrews {
  /** In the order they were made, whatever each does: nothing re-sorts with state. */
  readonly crews: ReadonlyArray<MateBarCrew>;
  /** Every crewmate of them once (`mateCrews`): what the place says to a reader who cannot see it. */
  readonly crewmates: ReadonlyArray<MateCrewsSeat>;
}

export interface MateBar {
  /** The tasks the Board's Backlog files (`taskNotStarted`); `null` until the tasks are read. */
  readonly board: number | null;
  /** The works at Draft, the crew's run first; `null` until every read they need is whole. */
  readonly inProgress: ReadonlyArray<MateBarRow> | null;
  readonly inReview: ReadonlyArray<MateBarRow> | null;
  /**
   * The Board's Backlog: the tasks taken into this Mate, in the order they start, then every other
   * task nobody started yet.
   */
  readonly backlog: ReadonlyArray<MateBarRow>;
  /**
   * Every other Mate's work under way (Drafts, Pull requests), as the Board's lanes hold it, each
   * row naming its Mate, marked where Needs you asks the reader about it, its press on the Board.
   */
  readonly others: ReadonlyArray<MateBarRow>;
  /** The project's merged work the next release carries, then what the latest release brought live. */
  readonly merged: ReadonlyArray<MateBarRow>;
  readonly live: ReadonlyArray<MateBarRow>;
  /**
   * The Mate's crews; `null` while it has none, or until its stops are counted too: the crews and
   * the count join the pill in one step.
   */
  readonly crew: MateBarCrews | null;
  readonly version: string | null;
  /** The project's Release button, as the Merged gate stands; none until the gate is read. */
  readonly release: MateBarRelease | null;
  /** The stops' counts are not whole: HQ's changes this build could not read, in words; none: all read. */
  readonly unread?: string | undefined;
  /**
   * What holds two or more of the Mate's Drafts where the reader's one press frees them all
   * (`SharedHold`, as each Draft's mark says it): its list says the cause and the press once.
   */
  readonly hold?: SharedHold | undefined;
}

/** Where HQ's Work state stands a work on the pill. */
const STOP_OF: Partial<Record<MateBarHqWork["state"], BarStop>> = { making: 1, checked: 2 };
/** An open change's stop: its card's where that reads it open, else HQ's state's. */
const openStopOf = (
  state: MateBarHqWork["state"],
  mark: Pick<WorkStanding, "stop"> | undefined,
): BarStop | undefined => {
  const told = STOP_OF[state];
  return told !== undefined && (mark?.stop === 1 || mark?.stop === 2) ? mark.stop : told;
};
/** Where HQ's Work state stands a landed work in the list. */
const LANDED_STOP_OF: Partial<Record<MateBarHqWork["state"], BarStop>> = { merged: 3, live: 4 };

/**
 * The tasks taken into a Mate and not started, in the order they were taken, the order they start:
 * the line under the Mate's work list and the chat's folded Up next rows.
 */
export function upNextOnMate<
  Task extends Pick<HqAppTask, "state" | "startedAt" | "taker" | "takenAt">,
>(tasks: ReadonlyArray<Task>, mateProjectId: string): ReadonlyArray<Task> {
  return tasks
    .filter((task) => task.taker?.mateProjectId === mateProjectId && nextOnItsMate(task))
    .toSorted((a, b) => (a.takenAt ?? "").localeCompare(b.takenAt ?? ""));
}

/** A builder at its own piece as a face: its corner spins while it builds or checks. */
function builderPieceSeat({ task, builder }: MateBarBuilderPiece): MateBarSeat {
  return {
    handle: builder.handle,
    name: builder.displayName,
    tint: builder.tint,
    kind: "writer",
    working: task.state === "working" || task.state === "checking",
    asks: false,
    chat: builder.currentThreadId,
  };
}

/**
 * A crew's crewmates as its faces, read from that crew's own feed: each works while its run's mood
 * says so (`moods`, by handle; none while the crew is not at work), asks while something of the
 * crew waits on the reader for it (`asking`, `crewAsking`: at work or not, as the Crew tab's card
 * says it), and opens its conversation in this crew. `asking` is `null` for a reader who only
 * reads along in a colleague's Mate: what its crews need waits on its owner, so nobody asks them.
 */
export function mateBarSeats(
  crewmates: ReadonlyArray<
    Pick<Crewmate, "handle" | "displayName" | "tint" | "kind" | "currentThreadId">
  >,
  moods: ReadonlyArray<{ readonly handle: string; readonly state: string }>,
  asking: ReadonlySet<string> | null,
): ReadonlyArray<MateBarSeat> {
  return crewmates.map((crewmate) => {
    const mood = moods.find((row) => row.handle === crewmate.handle)?.state;
    return {
      handle: crewmate.handle,
      name: crewmate.displayName,
      tint: crewmate.tint,
      kind: crewmate.kind,
      working: mood === "working" || mood === "coming",
      asks: asking !== null && (mood === "asks" || asking.has(crewmate.handle)),
      chat: crewmate.currentThreadId,
    };
  });
}

const keyOf = (number: number) => `#${String(number)}`;

/**
 * Where the work of the crew at work opens, as every press on it does (its row in either card, its
 * task in the Crew tab): the Draft its work is in, else its task on the Board, else its own task's
 * card, expanded. Always the work itself, never the crew.
 */
export function crewRunOpen(
  crewId: string,
  work: {
    /** The Draft its work is in, by number; `null` for none yet. */
    readonly draft: number | null;
    /** Its task on the Board, by HQ's id; `null` for the person's request, which no task holds. */
    readonly taskId: string | null;
  },
): Exclude<MateBarOpen, { readonly kind: "piece" }> {
  if (work.draft !== null) return { kind: "change", number: work.draft };
  if (work.taskId !== null) return { kind: "task", taskId: work.taskId };
  return { kind: "crew-run", crewId };
}

const SEAT_ORDER: Record<CrewMemberKind, number> = { lead: 0, writer: 1, reader: 2 };

/** A seat's state, as a face wears it: asking wins over working. */
export const barSeatState = (seat: Pick<MateBarSeat, "asks" | "working">): CrewFaceState =>
  seat.asks ? "asks" : seat.working ? "working" : "idle";

/**
 * A crew's task, as the Mate's work list draws it and opens it: at work, the row its run works;
 * up next, its task's row ending in Up next, which opens the task where the Board holds one and
 * its own task's card where only the person's request does; none while it has no task.
 */
function crewWork(
  crewId: string,
  doing: MateBarCrewDoing,
  rows: ReadonlyArray<MateBarRow>,
): MateBarRow | null {
  switch (doing.kind) {
    case "at-work":
      return rows.find((row) => row.crewRun === true) ?? null;
    case "up-next":
      return {
        key: `up-next:${doing.taskId ?? doing.title}`,
        title: doing.title,
        stop: 1,
        waits: false,
        word: WORK_CARD_WORDS.upNext,
        knownBy: doing.taskId === null ? "request" : "task",
        open: crewRunOpen(crewId, { draft: null, taskId: doing.taskId }),
      };
    case "setting-up":
    case "free":
      return null;
  }
}

/**
 * The Mate's crews on the pill, in the order they were made, each crewmate in seat order and
 * working where its crew's run or its own piece works; and its crewmates together. `null` while it
 * has none.
 */
function crewsOf(
  crews: ReadonlyArray<MateBarCrewInput>,
  pieces: ReadonlyArray<MateBarBuilderPiece>,
): (Omit<MateBarCrews, "crews"> & { readonly crews: ReadonlyArray<MateBarCrewInput> }) | null {
  if (crews.every((crew) => crew.seats.length === 0)) return null;
  const building = new Set(
    pieces.flatMap((piece) => (builderPieceSeat(piece).working ? [piece.builder.handle] : [])),
  );
  const drawn = crews.map((crew) => ({
    ...crew,
    seats: crew.seats
      .toSorted((a, b) => SEAT_ORDER[a.kind] - SEAT_ORDER[b.kind])
      .map((seat) => (building.has(seat.handle) ? { ...seat, working: true } : seat)),
  }));
  const crewmates = mateCrews(
    drawn.map((crew) => ({
      atWork: crew.doing.kind === "at-work",
      seats: crew.seats.map((seat) => ({ ...seat, state: barSeatState(seat) })),
    })),
  );
  return { crews: drawn, crewmates };
}

export function mateBar(input: MateBarInput): MateBar {
  const { mateProjectId, tasks, crews } = input;
  const drawn = crews === null ? null : crewsOf(crews, input.builderWork);
  const run = drawn?.crews.find((row) => row.doing.kind === "at-work");
  const runDoing = run?.doing.kind === "at-work" ? run.doing : null;
  const runAsks = run?.seats.some((seat) => seat.asks) === true;
  // The row the crew's run works waits on the reader where a crewmate of it asks them.
  const runRow = (row: Omit<MateBarRow, "waits">, waits: boolean): MateBarRow => ({
    ...row,
    crewRun: true,
    waits: waits || (runDoing !== null && runAsks),
  });
  const mine = (tasks ?? []).filter((task) => task.taker?.mateProjectId === mateProjectId);
  const runTask = mine.find((task) => runDoing?.task.id != null && task.id === runDoing.task.id);
  // The Draft the run's work is in: its task's, else the one the run works in.
  const runDraft = runTask?.change?.number ?? runDoing?.draft ?? null;
  // The Mate's Drafts and changes are the open Work rows HQ lists as its own, at their state's stop,
  // with what Needs you asks of the reader on them.
  const listed = (input.openWork ?? []).flatMap((work): ReadonlyArray<MateBarRow> => {
    const change = work.change;
    if (change === null || work.mate !== mateProjectId) return [];
    const mark = input.marks?.[changeWorkKey(change)];
    const stop = openStopOf(work.state, mark);
    if (stop === undefined) return [];
    const failed = mark?.tone === "failed";
    const ask = input.asks.get(changeWorkKey(change));
    const waits = ask !== undefined;
    const act = actOf(ask);
    const row = {
      key: keyOf(change),
      title: work.title,
      stop,
      number: change,
      ...(act === undefined ? {} : { act }),
      ...(failed ? { failed: true } : {}),
      open: { kind: "change", number: change },
    } as const;
    if (runDraft === change) return [runRow(row, waits)];
    return [{ ...row, waits }];
  });
  // The Draft the run's work is in is one of the Mate's listed: that row is the run's.
  const runInDraft = runDraft !== null && listed.some((row) => row.number === runDraft);
  // The hold two or more of its Drafts share is said once: their rows keep their mark alone.
  const holdOf = (row: MateBarRow) =>
    row.number === undefined ? undefined : input.marks?.[changeWorkKey(row.number)]?.hold;
  const holds = listed.flatMap((row) => holdOf(row) ?? []);
  const hold = holds.find(
    (each, index) => holds.findIndex((other) => sameHold(other, each)) !== index,
  );
  const drafted =
    hold === undefined
      ? listed
      : listed.map((row) => {
          const its = holdOf(row);
          return its !== undefined && sameHold(its, hold) ? { ...row, held: true as const } : row;
        });
  // HQ holds a task taken into the Mate as its Work in making before it starts; it waits its turn
  // (`queued`), never as a row.
  const upNext = tasks === null ? [] : upNextOnMate(tasks, mateProjectId);
  const waitingTurn = new Set(upNext.map((task) => task.id));
  // A started task HQ holds as the Mate's Work with no Draft yet is a row of its own, with HQ's ask
  // of the reader and its failure: its crew builds it. One its Mate replied to says so, as its row
  // on the Board does.
  const started = (input.openWork ?? []).flatMap((work): ReadonlyArray<MateBarRow> => {
    const stop = STOP_OF[work.state];
    const taskId = work.task;
    if (stop === undefined || taskId === null || work.change !== null) return [];
    if (work.mate !== mateProjectId || waitingTurn.has(taskId)) return [];
    const step = workStep(work, STEP_READER);
    const failed = step.tone === "failed";
    // A task its Mate replied to without a change asks its taker to mark it done.
    const ask = input.asks.get(taskWorkKey(taskId));
    const asks = ask !== undefined;
    const row = {
      key: `task:${taskId}`,
      title: work.title,
      stop,
      knownBy: "task",
      ...(failed ? { failed: true } : {}),
    } as const;
    if (run === undefined || taskId !== runTask?.id || runInDraft)
      return [
        {
          ...row,
          word: ask?.kind === "mark-done" ? WORK_CARD_WORDS.replied : MATE_BAR_WORDS.noDraft,
          waits: asks,
          open: { kind: "task", taskId },
        },
      ];
    return [runRow({ ...row, open: crewRunOpen(run.id, { draft: runDraft, taskId }) }, asks)];
  });
  // The row the crew's run works: the Draft its work is in, else its task's own row.
  const runCarrier = runInDraft
    ? keyOf(runDraft)
    : runTask !== undefined && started.some((row) => row.key === `task:${runTask.id}`)
      ? `task:${runTask.id}`
      : null;
  // The crew's run for no work HQ holds of the Mate's, or one whose task is not read: a row of its own.
  const runAlone =
    run === undefined || runDoing === null || runCarrier !== null
      ? []
      : [
          runRow(
            {
              key: `crew:${runDoing.task.id ?? run.id}`,
              title: runDoing.task.title,
              stop: 1,
              knownBy: runDoing.task.id === null ? "request" : "task",
              open: crewRunOpen(run.id, { draft: runDraft, taskId: runDoing.task.id }),
            },
            false,
          ),
        ];
  const pieces = input.builderWork.flatMap((piece): ReadonlyArray<MateBarRow> =>
    piece.draft === undefined
      ? [
          {
            key: `piece:${piece.task.id}`,
            title: piece.task.title,
            stop: 1,
            waits: false,
            knownBy: "request",
            builder: {
              name: piece.builder.displayName,
              tint: piece.builder.tint,
              working: builderPieceSeat(piece).working,
            },
            open: { kind: "piece", taskId: piece.task.id },
          },
        ]
      : [],
  );
  // The Board's Backlog, each task its own row: the Mate's taken ones first, in the order they
  // start, then every other task nobody started.
  const backlogRow = (task: MateBarTask, word?: string): MateBarRow => ({
    key: `task:${task.id}`,
    title: task.title,
    stop: 0,
    waits: false,
    knownBy: "task",
    ...(word === undefined ? {} : { word }),
    open: { kind: "task", taskId: task.id },
  });
  const backlog = [
    ...upNext.map((task) => backlogRow(task, WORK_CARD_WORDS.upNext)),
    ...(tasks ?? [])
      .filter((task) => !waitingTurn.has(task.id) && taskNotStarted(task))
      .map((task) => backlogRow(task)),
  ];
  // Every other Mate's work under way, each row naming its Mate: a Draft opens its review, a task
  // with no Draft yet its card on the Board.
  const others = (input.openWork ?? []).flatMap((work): ReadonlyArray<MateBarRow> => {
    const key = work.change === null ? undefined : changeWorkKey(work.change);
    const mark = key === undefined ? undefined : input.marks?.[key];
    const stop = openStopOf(work.state, mark);
    if (stop === undefined || work.mate === mateProjectId) return [];
    const row = {
      title: work.title,
      stop,
      waits: key !== undefined && input.asks.has(key),
      ...(mark?.tone === "failed" ? { failed: true } : {}),
      ...(work.mate == null ? {} : { mate: work.mate }),
    } as const;
    if (work.change !== null)
      return [
        {
          ...row,
          key: keyOf(work.change),
          number: work.change,
          open: { kind: "change", number: work.change },
        },
      ];
    if (work.task === null) return [];
    const task = { ...row, key: `task:${work.task}`, knownBy: "task" } as const;
    return [{ ...task, open: { kind: "task", taskId: work.task } }];
  });
  // The project's landed changes, at the stop HQ's Work stands them: Merged, then Live.
  const landed = (input.landedWork ?? []).flatMap((work): ReadonlyArray<MateBarRow> => {
    const stop = LANDED_STOP_OF[work.state];
    const change = work.change;
    if (stop === undefined || change === null) return [];
    return [
      {
        key: keyOf(change),
        title: work.title,
        stop,
        number: change,
        waits: false,
        open: { kind: "change", number: change },
      },
    ];
  });
  // Every read the Mate's late parts draw from has answered: they join the pill together.
  const whole = tasks !== null && input.openWork !== null && crews !== null;
  // The row the crew's run works leads Drafts.
  const runKey = runAlone[0]?.key ?? runCarrier;
  const atStop1 = [
    ...started.filter((row) => row.stop === 1),
    ...runAlone,
    ...pieces,
    ...drafted.filter((row) => row.stop === 1),
  ];
  const inProgress = [
    ...atStop1.filter((row) => row.key === runKey),
    ...atStop1.filter((row) => row.key !== runKey),
  ];
  const inReview = [
    ...started.filter((row) => row.stop === 2),
    ...drafted.filter((row) => row.stop === 2),
  ];
  // Each crew with its task's row, the very row the list draws for it.
  const crew =
    drawn === null
      ? null
      : {
          ...drawn,
          crews: drawn.crews.map((each) => ({
            ...each,
            work: crewWork(each.id, each.doing, [...inProgress, ...inReview]),
          })),
        };
  return {
    board: boardCount(tasks),
    inProgress: whole ? inProgress : null,
    inReview: whole ? inReview : null,
    backlog,
    others: whole ? others : [],
    merged: landed.filter((row) => row.stop === 3),
    live: landed.filter((row) => row.stop === 4),
    crew: whole ? crew : null,
    version: input.live,
    ...(input.unread === undefined ? {} : { unread: input.unread }),
    ...(whole && hold !== undefined ? { hold } : {}),
    release: input.release,
  };
}

/** A lane of the Mate's work list: the Board's lane of the same stop, by the Board's own id. */
export interface MateTaskGroup {
  readonly id: "queued" | "progress" | "review" | "merged" | "live";
  /** The lane holds the other Mates' work (`MateBar.others`), not this Mate's. */
  readonly others?: true;
  readonly rows: ReadonlyArray<MateBarRow>;
}

/** Each stop's lane, by its stop. */
const LANE_OF_STOP = ["queued", "progress", "review", "merged", "live"] as const;
/**
 * The lanes in the list's order: what the Mate works on first, then the Task Board's: Backlog, the
 * other Mates' work under way, what landed.
 */
const LIST_ORDER = [
  { id: "progress" },
  { id: "review" },
  { id: "queued" },
  { id: "progress", others: true },
  { id: "review", others: true },
  { id: "merged" },
  { id: "live" },
] as const;

/** A lane's name, the Board's for the same lane (`LANE_WORDS`). */
export const mateTaskGroupName = (id: MateTaskGroup["id"]): string =>
  LANE_WORDS[LANE_OF_STOP.indexOf(id)] ?? LANE_WORDS[1];

/** The Mate's own lanes of work under way (Drafts, Pull requests), ahead of the Task Board. */
export const isUnderWayGroup = (group: Pick<MateTaskGroup, "id" | "others">): boolean =>
  group.others !== true && (group.id === "progress" || group.id === "review");

/**
 * The Mate's work as its work list files it, in the Board's lanes and words: what it has under way
 * (Drafts, Pull requests), then the Task Board (the Backlog, its taken tasks first, the other
 * Mates' work under way, then what landed: Merged, Live).
 * Each row stands once, in the lane of the stop HQ's Work stands it at, whatever it waits on; in
 * each lane what waits on the reader leads. A lane with no row is left out.
 */
export function mateTaskGroups(
  bar: Pick<MateBar, "inProgress" | "inReview" | "backlog" | "others" | "merged" | "live">,
): ReadonlyArray<MateTaskGroup> {
  const own = [
    ...bar.backlog,
    ...(bar.inProgress ?? []),
    ...(bar.inReview ?? []),
    ...bar.merged,
    ...bar.live,
  ];
  return LIST_ORDER.map((lane): MateTaskGroup => {
    const stop = LANE_OF_STOP.indexOf(lane.id);
    const its = ("others" in lane ? bar.others : own).filter((row) => row.stop === stop);
    const rows = [...its.filter((row) => row.waits), ...its.filter((row) => !row.waits)];
    return "others" in lane ? { id: lane.id, others: true, rows } : { id: lane.id, rows };
  }).filter((group) => group.rows.length > 0);
}

/** Whether anyone of a crew has a turn running now. */
export const barCrewWorks = (crew: Pick<MateBarCrew, "seats">): boolean =>
  crew.seats.some((seat) => seat.working);

/** The app bar's own words; the lanes' names in the Mate's work list are `LANE_WORDS`'. */
export const MATE_BAR_WORDS = {
  board: "Board",
  /** A task's row in the work list while no Draft holds its work: the task stands on the Board. */
  noDraft: "No Draft yet",
  /** The Mate's one count on the pill: its Drafts and pull requests together. */
  workCount: (count: number) =>
    `${countWords(count, "change", "changes")} in Drafts or pull requests`,
  /** The crews' place: whose crews, then every crewmate of them. */
  crews: (mateName: string) => `${mateName}'s crews`,
  /** The Mate's crews the bar has no mark for beside those at work, after a line. */
  moreCrews: (count: number) => `+${countWords(count, "crew", "crews")}`,
  /** The crews' popover's foot: the Crew tab itself. */
  crewTab: "Crew tab",
  /**
   * Where the project's press leads, its settings, named with the project as the press folds its
   * name away; then the version production runs.
   */
  projectSaid: (projectName: string, version: string | null) =>
    version === null ? `${projectName} settings` : `${projectName} settings, ${version} is live`,
  /** The Mate's work: its press in the head, and the panel it opens. */
  work: (mateName: string) => `${mateName}'s work`,
  workSaid: (mateName: string, count: number, waits: boolean) =>
    `${mateName}'s work, ${countWords(count, "open", "open")}${waits ? ", waiting for you" : ""}`,
  /** The release tray in the work panel: opens what the next release takes, or how one goes. */
  releaseReview: "Review release",
  releaseShow: "Show the release",
  releaseFold: "Fold the release",
  /** A lane of the Mate's own in its work panel: whose Drafts, whose Pull requests. */
  lane: (mateName: string, lane: string) => `${mateName}\u2019s ${lane}`,
  /** Beside a lane's title while a row of it offers the press: what it does, and not yet. */
  laneFollows: {
    accept: "Accept opens a pull request. Nothing goes live.",
    merge: "Merge adds it to main. Not live yet.",
  },
  /** A Backlog task's quick press in the work panel: the Mate takes it, as the Board's Take does. */
  assign: (mate: string) => `Assign to ${mate}`,
  assigning: "Assigning",
  /** The way back from a work to the panel's list. */
  workBack: "Work",
  /** The panel's part below the Mate's own work: the project's Board, and its press. */
  taskBoard: "Task Board",
  openBoard: "Open Task board",
  /** Beside Production at the panel's foot: a version runs there. */
  live: "Live",
  /** The Board's close, back to the page it was opened from. */
  closeBoard: "Close Task board",
  /** The Mate's own part with no work under way: free, or at work on what has no Draft yet. */
  noWork: (mateName: string) => ({
    free: {
      title: `${mateName} is ready for a task`,
      line: `Tell ${mateName} what to do in chat, or assign a\u00a0task from the backlog.`,
    },
    working: {
      title: `${mateName} is working`,
      line: "Its Drafts show up here as it works.",
    },
  }),
  /** The way a task goes, step by step, each with what it means. */
  way: {
    works: (mateName: string) => `${mateName} works on your request and turns it into a Draft.`,
    /** The Board's drawing while it shows some Mates' work together. */
    workTogether: (mateNames: string) =>
      `${mateNames} work on your requests and turn them into Drafts.`,
    /** The first step: the tasks nobody started yet, which a Mate takes into a Draft. */
    backlog: "Tasks nobody started yet. A Mate takes them from here into a Draft.",
    /** The Board's drawing while it shows every Mate's work. */
    everyone: "Everyone",
    everyoneWorks: "Every Mate working on this project, and the tasks they take.",
    drafts: "Changes a Mate is making, and those waiting for you to accept or edit.",
    /** The lanes' Pull requests, short where the drawing's steps stand close (design-system.md §2). */
    readyName: "PRs",
    ready: "Changes you accepted, not in your project's code yet.",
    merged: "Merged into your project's code, and not released yet.",
    production:
      "Production: what everyone using your app sees. A release puts the merged code there.",
    /** A Stage's source: the merged code people read, another branch by its own name. */
    stage: (name: string, branch: string, lacks?: StageLacks) =>
      lacks !== undefined
        ? `${stageLacksSentence(name, lacks)}.`
        : branch === "main"
          ? `${name} runs the merged code.`
          : `${name} builds from ${branch}.`,
  },
  release: {
    rest: "Release",
    offered: "Release",
    releasing: "Releasing…",
    rollingBack: "Rolling back…",
    released: "Released",
    rolledBack: "Rolled back",
    // Nothing waits: the button names its act, not a state Production was in once.
    current: "Release",
    failed: "Release failed",
  },
  /** The failed word where a phone's bar has no room for the whole; its card and name say it all. */
  releaseFailedShort: "Failed",
  /** What the Release button's mark says to a screen reader, after the button's word. */
  releaseWaits: ({ can, count, commits }: ReleaseWaitMark) => {
    const what = carriedWords(count ?? 0, commits) ?? "Merged changes";
    return can ? `${what} ready for you to release` : `${what} wait for a release by someone else`;
  },
  /** What a roll back says while it runs, and once it landed: the release it goes back to. */
  rollingBackTo: (tag: string) => `Rolling back to ${tag}`,
  rolledBackTo: (tag: string) => `Rolled back to ${tag}`,
  settings: (mateName: string) => `${mateName}'s settings`,
  mateMenu: (mateName: string) => `${mateName}'s menu`,
  sidePanel: "Side panel",
  back: (mateName: string) => `Back to ${mateName}`,
  /** A crewmate's chip in its own conversation: who, and in which crew. */
  crewmateSaid: (name: string, crewName: string) => `${name}, in ${crewName}`,
  openItsSite: "Open its site",
  /** The chip's popover: the crewmate's page in the Crew tab. */
  crewmatePage: (name: string) => `${name}'s page`,
  /** The chip's popover: this crewmate starts fresh, keeping its job and its work. */
  clearThisConversation: "Clear this conversation",
  /** The Mate's own start-over: its conversation archived, a fresh one in its place. */
  startFresh: "Archive and start fresh",
} as const;
