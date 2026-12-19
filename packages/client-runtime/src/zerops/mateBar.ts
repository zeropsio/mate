/**
 * What a Mate's app bar says, part by part: the tasks the Board's Backlog files, the Mate's work at
 * In progress and In review as the rows its popover lists (the open Work HQ lists as the Mate's, its
 * Drafts and its tasks with no Draft yet, its crew's run and builders' pieces included), the taken tasks waiting their turn
 * on it, its crews as one cluster of their crewmates and each crew's line-up, the version
 * production runs, and the release waiting for production.
 *
 * Pure: the pill and its popovers draw this answer and compute none of it. A stop's count is the
 * number of its rows, and neither stands before the reads it comes from are whole.
 */
import { countWords } from "@t3tools/shared/listWords";
import type { CrewMemberKind, CrewTask, Crewmate, ThreadId } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { nextOnItsMate, type HqAppTask } from "@t3tools/shared/hqIntake";
import { changeWorkKey } from "@t3tools/shared/hqWork";
import type { HqWorkRow } from "@t3tools/shared/hqWork";

import {
  crewLineUp,
  mateCrews,
  type CrewCluster,
  type CrewFaceState,
  type CrewLineUpModel,
  type CrewLineUpReader,
  type MateCrewsSeat,
} from "./crew/crewLineUp.ts";
import { BACKLOG_WORD, WORK_CARD_WORDS } from "./phaseWords.ts";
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

/** The two stops a Mate's own work stands at on the pill: In progress (1) and In review (2). */
export type BarStop = 1 | 2;

/** A task of the application as the bar reads it. */
export type MateBarTask = Pick<
  HqAppTask,
  "id" | "title" | "state" | "startedAt" | "taker" | "change" | "work" | "progress"
>;

/**
 * One of the application's open Works as HQ holds it (`app-work`'s In progress and In review
 * rows): its stop is its state, `ask` what it asks of the reader, `mate` the Mate it belongs to;
 * a task's row fails as its step says (`workStep`), a Draft's as its card's mark does
 * (`MateBarInput.marks`).
 */
export type MateBarHqWork = WorkStepRow &
  Pick<HqWorkRow, "task" | "change" | "title" | "ask"> & {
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

/** A place of a project the person may stand on, or none of the three. */
export type BarHere = "mate" | "board" | "project" | null;

/** How the head's Release button looks: at rest, a release to make, on its way, just live, failed. */
export type ReleaseButtonLook = "rest" | "offered" | "releasing" | "released" | "failed";

/**
 * What the Release button opens: the release's card under it (with a `tag`, that release's own),
 * or the sheet of what has no card: a roll back to the release `tag` on its way, a first Put it
 * live while it runs.
 */
export type ReleaseOpens =
  | { readonly kind: "card"; readonly tag?: string }
  | { readonly kind: "rollback"; readonly tag: string }
  | { readonly kind: "put-live" };

/** The head's Release button, as the Merged gate stands: its look, its sentence, what it opens. */
export interface MateBarRelease {
  readonly look: ReleaseButtonLook;
  readonly said: string;
  readonly opens: ReleaseOpens;
}

/**
 * The Release button for one state of the Merged gate, `view` as the gate draws it now; `null`
 * while HQ has said nothing of the application's releases. On a Mate's bar (`mate`, its project
 * id) a landed release is the Mate's news only where it carries a change of that Mate's; the
 * project's bar with no Mate (`null`) says the application's. A release that failed opens the one
 * that waits now where the reader may make it, else the failed one; a roll back on its way opens
 * its own sheet (`rollsBackTo`).
 */
export function mateBarRelease(
  gate: MergedGateState,
  view: Pick<MergedGateView, "head" | "tone"> | null,
  rollsBackTo: string | undefined,
  mate: string | null,
): MateBarRelease | null {
  if (view === null) return null;
  const said = view.head;
  switch (gate.g) {
    case "releasing":
      return {
        look: "releasing",
        said,
        opens:
          rollsBackTo === undefined ? { kind: "card" } : { kind: "rollback", tag: rollsBackTo },
      };
    case "failed":
      return {
        look: "failed",
        said,
        opens: gate.next === null ? { kind: "card", tag: gate.version } : { kind: "card" },
      };
    case "released":
      // Just live for a day (the gate's own clock), and on a Mate's bar its own change among it;
      // otherwise nothing new to release.
      return view.tone === "ok" && (mate === null || gate.mates.includes(mate))
        ? { look: "released", said, opens: { kind: "card", tag: gate.version } }
        : { look: "rest", said, opens: { kind: "card", tag: gate.version } };
    case "ready":
    case "unknown":
      return { look: "offered", said, opens: { kind: "card" } };
    default:
      return { look: "rest", said, opens: { kind: "card" } };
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
   * HQ's open Work of the application, In progress and In review; `null` until read. The rows HQ
   * lists as the Mate's are its own work, a Draft or a task with no Draft yet: the Mate's copies
   * and branches are never a row.
   */
  readonly openWork: ReadonlyArray<MateBarHqWork> | null;
  /**
   * Where each open Draft's card stands (`draftMarks`), by Work key: the one answer to whether its
   * row failed, and whether its Mate is at work on it, when HQ's ask of the reader marks it not
   * until it stops, as its card holds its Accept. A Draft not yet marked has not failed.
   */
  readonly marks?:
    | Readonly<
        Record<
          string,
          Pick<WorkStanding, "tone"> & {
            readonly atWork?: true;
            readonly hold?: SharedHold | undefined;
          }
        >
      >
    | undefined;
  /** Its builders' own pieces on their way to a Draft and those its open Drafts carry. */
  readonly builderWork: ReadonlyArray<MateBarBuilderPiece>;
  /** The Mate's crews in the order they were made; `null` until each one's feed is read. */
  readonly crews: ReadonlyArray<MateBarCrewInput> | null;
  /** The version production runs; `null` where nothing runs there yet. */
  readonly live: string | null;
  /** The Release button; `null` until the application's Merged gate is read. */
  readonly release: MateBarRelease | null;
  /**
   * HQ sent changes of the application this build could not read, in the words every surface says
   * it (`unreadChangesWords`): the stops' counts are not whole. None where all were read.
   */
  readonly unread?: string | undefined;
  /** A read the work list needs failed, in words naming it; none while each answered or reads on. */
  readonly failedRead?: string | undefined;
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
 * Update Preview.
 */
export interface MateBarAct {
  readonly press: "accept" | "accept-merge" | "merge" | "rebuild";
  readonly word: string;
}

const actOf = (ask: MateBarHqWork["ask"]): MateBarAct | undefined =>
  ask === undefined || ask === null ? undefined : workAskPress(ask.kind);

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
  /**
   * Someone is known at work on it now: its Mate's turn on its Draft (the mark's `atWork`), the
   * crew's run, or its builder working. A row with nothing asked and none of these is not.
   */
  readonly busy?: true | undefined;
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
  readonly open: MateBarOpen;
}

/** One of the Mate's crews as the crews' popover draws it. */
export interface MateBarCrew {
  readonly id: string;
  readonly name: string;
  readonly doing: MateBarCrewDoing;
  /** Its crewmates in seat order (lead, builders, reviewers), each as it is in THIS crew. */
  readonly seats: ReadonlyArray<MateBarSeat>;
  /** Its task as the Mate's work list draws it (`crewWork`); `null` while it has none. */
  readonly work: MateBarRow | null;
}

/** The Mate's crews on the pill: one cluster of their crewmates, and the crews it opens. */
export interface MateBarCrews {
  /** In the order they were made, whatever each does: nothing re-sorts with state. */
  readonly crews: ReadonlyArray<MateBarCrew>;
  /** Every crewmate of them once (`mateCrews`), the crew at work first; its corner the one state. */
  readonly cluster: CrewCluster;
  /** The crewmates behind the cluster, in its order: what it says to a reader who cannot see it. */
  readonly crewmates: ReadonlyArray<MateCrewsSeat>;
}

export interface MateBar {
  /** The tasks the Board's Backlog files (`taskNotStarted`); `null` until the tasks are read. */
  readonly board: number | null;
  /** The works at In progress, the crew's run first; `null` until every read they need is whole. */
  readonly inProgress: ReadonlyArray<MateBarRow> | null;
  readonly inReview: ReadonlyArray<MateBarRow> | null;
  /** Taken into this Mate and not started: waiting their turn. */
  readonly queued: number;
  /**
   * The Mate's crews; `null` while it has none, or until its stops are counted too: the crews, the
   * count and the release's mark join the pill in one step.
   */
  readonly crew: MateBarCrews | null;
  /**
   * The Mate's work as its tasks panel lists it, once its tasks, HQ's open Work and every crew's
   * feed are read, whatever the Merged gate's read: the list never waits on the release. `mateBar`
   * always says it; a bar drawn by hand (a design harness) may leave it out for the stops' own.
   */
  readonly list?: {
    readonly inProgress: ReadonlyArray<MateBarRow>;
    readonly inReview: ReadonlyArray<MateBarRow>;
    readonly crew: MateBarCrews | null;
  } | null;
  readonly version: string | null;
  /** None until the stops are counted, as the crews. */
  readonly release: MateBarRelease | null;
  /** The stops' counts are not whole: HQ's changes this build could not read, in words; none: all read. */
  readonly unread?: string | undefined;
  /** A read the work list needs failed, in words naming it (`MateBarInput.failedRead`). */
  readonly failedRead?: string | undefined;
  /**
   * What holds two or more of the Mate's Drafts where the reader's one press frees them all
   * (`SharedHold`, as each Draft's mark says it): its list says the cause and the press once.
   */
  readonly hold?: SharedHold | undefined;
}

/** Where HQ's Work state stands a work on the pill. */
const STOP_OF: Partial<Record<MateBarHqWork["state"], BarStop>> = { making: 1, checked: 2 };

/**
 * The tasks taken into a Mate and not started, in the order they were taken, the order they start:
 * the line under the Mate's work list and the chat's folded Up next rows.
 */
export function upNextOnMate<
  Task extends Pick<HqAppTask, "state" | "startedAt" | "taker" | "takenAt">,
>(tasks: ReadonlyArray<Task>, mateProjectId: string): ReadonlyArray<Task> {
  // `filter` already copies, and `toSorted` is not in Hermes.
  return tasks
    .filter((task) => task.taker?.mateProjectId === mateProjectId && nextOnItsMate(task))
    .sort((a, b) => (a.takenAt ?? "").localeCompare(b.takenAt ?? ""));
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
const seatState = (seat: MateBarSeat): CrewFaceState =>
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
 * working where its crew's run or its own piece works; and their one cluster. `null` while it has
 * none.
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
    // A copy, so the sort leaves the input be; `toSorted` is not in Hermes.
    seats: [...crew.seats]
      .sort((a, b) => SEAT_ORDER[a.kind] - SEAT_ORDER[b.kind])
      .map((seat) => (building.has(seat.handle) ? { ...seat, working: true } : seat)),
  }));
  const { cluster, crewmates } = mateCrews(
    drawn.map((crew) => ({
      atWork: crew.doing.kind === "at-work",
      seats: crew.seats.map((seat) => ({ ...seat, state: seatState(seat) })),
    })),
    {
      working: drawn.some((crew) => crew.doing.kind === "at-work"),
      asks: false,
    },
  );
  return { crews: drawn, cluster, crewmates };
}

/**
 * A crew's line-up in the crews' popover, at 32: the reader in Reviews while nobody sits there,
 * and `marked` (the crewmate whose conversation is open) on the picked ground.
 */
export function mateBarLineUp(
  crew: MateBarCrew,
  you: CrewLineUpReader | null,
  marked: string | null,
): CrewLineUpModel {
  return crewLineUp({
    seats: crew.seats.map((seat) => ({
      handle: seat.handle,
      name: seat.name,
      tint: seat.tint,
      shape: seat.shape,
      kind: seat.kind,
      state: seatState(seat),
    })),
    you,
    editing: false,
    size: 32,
    marked,
  });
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
    busy: true,
    waits: waits || (runDoing !== null && runAsks),
  });
  const mine = (tasks ?? []).filter((task) => task.taker?.mateProjectId === mateProjectId);
  const runTask = mine.find((task) => runDoing?.task.id != null && task.id === runDoing.task.id);
  // The Draft the run's work is in: its task's, else the one the run works in.
  const runDraft = runTask?.change?.number ?? runDoing?.draft ?? null;
  // The Mate's Drafts and changes are the open Work rows HQ lists as its own, at their state's stop,
  // with HQ's ask of the reader.
  const listed = (input.openWork ?? []).flatMap((work): ReadonlyArray<MateBarRow> => {
    const stop = STOP_OF[work.state];
    const change = work.change;
    if (stop === undefined || change === null || work.mate !== mateProjectId) return [];
    const mark = input.marks?.[changeWorkKey(change)];
    const failed = mark?.tone === "failed";
    const waits = work.ask != null && mark?.atWork !== true;
    const act = waits ? actOf(work.ask) : undefined;
    const row = {
      key: keyOf(change),
      title: work.title,
      stop,
      number: change,
      ...(act === undefined ? {} : { act }),
      ...(failed ? { failed: true } : {}),
      ...(mark?.atWork === true ? { busy: true as const } : {}),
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
    // Whether it waits on the reader is HQ's ask alone, the one answer its menu row, Needs you and
    // the count read; a task its Mate replied to without a change asks its taker to mark it done.
    const asks = work.ask != null;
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
          word: work.ask?.kind === "mark-done" ? WORK_CARD_WORDS.replied : MATE_BAR_WORDS.noDraft,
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
            ...(builderPieceSeat(piece).working ? { busy: true as const } : {}),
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
  // Every read the work list draws from has answered (`list`); the pill's crews, count and Release
  // also wait on the Merged gate, to join it in one step.
  const listWhole = tasks !== null && input.openWork !== null && crews !== null;
  const whole = listWhole && input.release !== null;
  // The row the crew's run works leads In progress.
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
    queued: upNext.length,
    crew: whole ? crew : null,
    list: listWhole ? { inProgress, inReview, crew } : null,
    ...(input.failedRead === undefined ? {} : { failedRead: input.failedRead }),
    version: input.live,
    ...(input.unread === undefined ? {} : { unread: input.unread }),
    ...(whole && hold !== undefined ? { hold } : {}),
    release: whole ? input.release : null,
  };
}

/** A group of the Mate's tasks, by the step it stands at or what waits on the reader. */
export interface MateTaskGroup {
  readonly id: "accept" | "merge" | "you" | "onWay" | "with";
  readonly rows: ReadonlyArray<MateBarRow>;
}

/**
 * The Mate's work as its tasks panel lists it: its Drafts to accept, then the accepted ones the
 * reader merges, then whatever else waits on the reader (a failed check, a question, Update
 * Preview, a lost connection), then the accepted ones on their way to main that wait on no one
 * reading (their checks run, or the code they build on merges first), then what is with the Mate
 * and its crew, nothing asked of the reader: a
 * crew's run, a builder's piece, a task with no Draft yet, a Draft it has not handed over (its row
 * says whether it is at work or waits for it). A group with no row is left out.
 */
export function mateTaskGroups(
  bar: Pick<MateBar, "inProgress" | "inReview">,
): ReadonlyArray<MateTaskGroup> {
  const rows = [...(bar.inProgress ?? []), ...(bar.inReview ?? [])];
  const groupOf = (row: MateBarRow): MateTaskGroup["id"] =>
    !row.waits
      ? row.failed === true
        ? "you"
        : row.stop === 2
          ? "onWay"
          : "with"
      : row.held === true || row.failed === true || row.act === undefined
        ? "you"
        : row.act.press === "accept" || row.act.press === "accept-merge"
          ? "accept"
          : row.act.press === "merge"
            ? "merge"
            : "you";
  return (["accept", "merge", "you", "onWay", "with"] as const)
    .map((id) => {
      const its = rows.filter((row) => groupOf(row) === id);
      return { id, rows: [...its.filter((row) => row.waits), ...its.filter((row) => !row.waits)] };
    })
    .filter((group) => group.rows.length > 0);
}

/** The app bar's own words; the stops' names in the Mate's work list are `WORK_PHASE_WORDS`'. */
export const MATE_BAR_WORDS = {
  board: "Board",
  /** A task's row in the work list while no Draft holds its work: the task stands on the Board. */
  noDraft: "No Draft yet",
  mateSaid: (mateName: string) => `${mateName}'s work`,
  /** The Mate's one count on the pill: its work In progress and In review together. */
  workCount: (count: number) => `${countWords(count, "work", "works")} in progress or in review`,
  queuedSaid: (queued: number) =>
    `${countWords(queued, "taken task waits its", "taken tasks wait their")} turn`,
  /** The crews' cluster: whose crews, then every crewmate in it. */
  crews: (mateName: string) => `${mateName}'s crews`,
  /** The crews' popover's foot: the Crew tab itself. */
  crewTab: "Crew tab",
  /**
   * Where the project's press leads, its settings, named with the project as the press folds its
   * name away; then the version production runs.
   */
  projectSaid: (projectName: string, version: string | null) =>
    version === null ? `${projectName} settings` : `${projectName} settings, ${version} is live`,
  /** The panel's button, its title and the way back to its list all name it the Mate's work. */
  tasks: (mateName: string) => `${mateName}'s work`,
  tasksSaid: (mateName: string, count: number, waits: boolean) =>
    `${mateName}'s work, ${countWords(count, "open", "open")}${waits ? ", waiting for you" : ""}`,
  /** The way back from a task to the panel's list. */
  tasksBack: (mateName: string) => `${mateName}'s work`,
  taskBoard: "Task Board",
  /** The Task Board press with what its Backlog holds (`boardCount`): tasks nobody has started. */
  taskBoardSaid: (count: number) => `Task Board, ${String(count)} in ${BACKLOG_WORD}`,
  taskGroup: {
    accept: "Drafts to accept",
    merge: "Ready to merge",
    you: "Waiting for you",
    /** Accepted, waiting on no one reading: its checks run, or the code it builds on merges first. */
    onWay: "On the way",
  },
  /** The group of what is with the Mate and its crew, nothing asked of the reader. */
  withMate: (mateName: string) => `With ${mateName}`,
  /** The panel's list once every read is whole and nothing of the Mate's is open. */
  noTasks: "No open work",
  /** HQ's open work did not answer: the list is not known, never empty. */
  workUnread: (mateName: string) =>
    `HQ did not answer for ${mateName}'s work, so the list is not known yet.`,
  /** A crew of the Mate's sets up, with no task yet: the list is not empty. */
  crewSettingUp: (mateName: string) => `${mateName}'s crew is setting up`,
  /** The panel's list while a read it needs has not answered: nothing is known to be open or not. */
  readingTasks: (mateName: string) => `Reading ${mateName}'s work…`,
  /** The way a task goes, step by step, each with what it means. */
  way: {
    works: (mateName: string) => `${mateName} works on your request and turns it into a Draft.`,
    /** The Mate's step with how many it or its crew is known at work on now. */
    atWork: (mateName: string, count: number) =>
      `${mateName} and its crew are at work on ${countWords(count, "task", "tasks")} now.`,
    drafts: "Drafts of changes waiting for you to accept or edit.",
    /** Its step's name, the one place that calls accepted changes PRs (design-system.md §2). */
    readyName: "PRs",
    ready: "You accepted these and the checks passed. Merge them into main when you want.",
    merged: "The change is now in main, your project's code. It is not live yet.",
    live: "Released. Everyone using your app can see the change.",
  },
  release: {
    rest: "Release",
    offered: "Release",
    releasing: "Releasing…",
    released: "Released",
    failed: "Release failed",
  },
  workspace: (mateName: string) => `${mateName}'s workspace`,
  settings: (mateName: string) => `${mateName}'s settings`,
  /** The Mate's menu row to its settings' Where it runs. */
  whereItRuns: (mateName: string) => `Where ${mateName} runs`,
  /** Its project's services Zerops says failed or stopped, by name. */
  notRunning: (names: ReadonlyArray<string>) => `${names.join(", ")} not running`,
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
