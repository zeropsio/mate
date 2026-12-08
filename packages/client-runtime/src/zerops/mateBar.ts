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
import type { CrewMemberKind, CrewTask, Crewmate, ThreadId } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { nextOnItsMate, type HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqWorkRow } from "@t3tools/shared/hqWork";

import { offered } from "./addressAnswers.ts";
import type { AppAddress } from "./appAddresses.ts";
import {
  crewCluster,
  crewLineUp,
  type CrewCluster,
  type CrewFaceState,
  type CrewLineUpModel,
  type CrewLineUpReader,
} from "./crew/crewLineUp.ts";
import { FAILED_WORD, NEEDS_YOU_WORD } from "./phaseWords.ts";
import { taskNotStarted } from "./work/taskWork.ts";
import { workNeedWord, workUntoldByHolders, type WorkHolderChange } from "./work/workStep.ts";

/** The two stops a Mate's own work stands at on the pill: In progress (1) and In review (2). */
export type BarStop = 1 | 2;

/** A task of the application as the bar reads it. */
export type MateBarTask = Pick<
  HqAppTask,
  "id" | "title" | "state" | "startedAt" | "taker" | "change" | "work"
>;

/**
 * One of the application's open Works as HQ holds it (`app-work`'s In progress and In review
 * rows): its stop is its state, `ask` what it asks of the reader, `mate` the Mate it belongs to.
 */
export type MateBarHqWork = Pick<
  HqWorkRow,
  "task" | "change" | "title" | "ask" | "mate" | "failed"
> & { readonly state: HqWorkRow["state"] | "unknown" };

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
  /** Its run works a task, with its pieces in the Mate's code, of all; `null` before a plan. */
  | {
      readonly kind: "at-work";
      readonly task: { readonly id: string | null; readonly title: string };
      readonly meter: { readonly done: number; readonly total: number } | null;
    }
  /** A task given to it waits until no other crew works. */
  | { readonly kind: "up-next"; readonly title: string }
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
  readonly crewName: string;
  readonly task: Pick<CrewTask, "id" | "state" | "title">;
  readonly builder: Pick<Crewmate, "handle" | "displayName" | "tint" | "currentThreadId">;
  /** The Mate's open Draft that carries it: that Draft's row wears the builder's face. */
  readonly draft?: { readonly repo: string; readonly number: number } | undefined;
}

export interface MateBarReleaseInput {
  /** Merged changes wait and the reader may release them. */
  readonly offered: boolean;
  readonly releasing: boolean;
  readonly failed: boolean;
  /** How many changes the next release carries (HQ's application work `release.carries`). */
  readonly carries: number;
  /** The version it cuts, or the one on its way. */
  readonly tag: string | null;
  /** How far a release on its way is, as its steps stand (`releaseMeter`). */
  readonly progress: { readonly done: number; readonly total: number } | null;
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
   * The application's changes; `null` until read. A Draft another Draft holds stands as no row:
   * its holder's row tells it, on the pill as on the Board.
   */
  readonly changes: ReadonlyArray<WorkHolderChange> | null;
  /** Its builders' own pieces on their way to a Draft and those its open Drafts carry. */
  readonly builderWork: ReadonlyArray<MateBarBuilderPiece>;
  /** The Mate's crews in the order they were made; `null` until each one's feed is read. */
  readonly crews: ReadonlyArray<MateBarCrewInput> | null;
  /** The version production runs; `null` where nothing runs there yet. */
  readonly live: string | null;
  readonly release: MateBarReleaseInput;
}

/** Where a row of the Mate's popover goes when pressed. */
export type MateBarOpen =
  /** A Draft or change: its review. */
  | { readonly kind: "change"; readonly repo: string; readonly number: number }
  /** The crew's run: its card, or the Crew tab. */
  | { readonly kind: "crew-run" }
  /** A builder's own piece: its builder's conversation. */
  | { readonly kind: "piece"; readonly taskId: string }
  /** A task HQ holds as the Mate's Work with no Draft yet: the task on the Board. */
  | { readonly kind: "task"; readonly taskId: string };

/** One work of the Mate's, as its popover lists it and its stop counts it. */
export interface MateBarRow {
  readonly key: string;
  readonly title: string;
  readonly stop: BarStop;
  /** It waits on the reader: its word and mark in the attention ink. */
  readonly waits: boolean;
  readonly failed?: boolean | undefined;
  readonly number?: number | undefined;
  /** The one word at its end: what it needs of the reader, else that it failed. */
  readonly word: string | null;
  /** A quiet second fact after its title; `null`: none. */
  readonly note: string | null;
  /** The crew or the builder building it, with its pieces in where a run's are counted. */
  readonly crew: {
    readonly name: string;
    readonly seats: ReadonlyArray<MateBarSeat>;
    readonly meter: { readonly done: number; readonly total: number } | null;
  } | null;
  readonly open: MateBarOpen;
}

/** One of the Mate's crews as the crews' popover draws it. */
export interface MateBarCrew {
  readonly id: string;
  readonly name: string;
  readonly doing: MateBarCrewDoing;
  /** Its crewmates in seat order (lead, builders, reviewers), each as it is in THIS crew. */
  readonly seats: ReadonlyArray<MateBarSeat>;
}

/** The Mate's crews on the pill: one cluster of their crewmates, and the crews it opens. */
export interface MateBarCrews {
  /** In the order they were made, whatever each does: nothing re-sorts with state. */
  readonly crews: ReadonlyArray<MateBarCrew>;
  /**
   * Every crewmate of them once, the first crew's lead first and then in seat order across the
   * crews; its corner the one state: something asks, else something works, else nothing.
   */
  readonly cluster: CrewCluster;
  /** The names behind the cluster, in its order: what it says to a reader who cannot see it. */
  readonly names: ReadonlyArray<string>;
}

export type MateBarRelease =
  | { readonly kind: "none" }
  | { readonly kind: "ready"; readonly count: number; readonly tag: string | null }
  | {
      readonly kind: "releasing";
      readonly tag: string | null;
      readonly progress: { readonly done: number; readonly total: number } | null;
    }
  | { readonly kind: "failed"; readonly tag: string | null };

export interface MateBar {
  /** The tasks the Board's Backlog files (`taskNotStarted`); `null` until the tasks are read. */
  readonly board: number | null;
  /** The works at In progress, the crew's run first; `null` until every read they need is whole. */
  readonly inProgress: ReadonlyArray<MateBarRow> | null;
  readonly inReview: ReadonlyArray<MateBarRow> | null;
  /** Taken into this Mate and not started: waiting their turn. */
  readonly queued: number;
  /** The Mate's crews; `null` while it has none, or they are not read yet. */
  readonly crew: MateBarCrews | null;
  readonly version: string | null;
  readonly release: MateBarRelease;
}

/** Where HQ's Work state stands a work on the pill. */
const STOP_OF: Partial<Record<MateBarHqWork["state"], BarStop>> = { making: 1, checked: 2 };

/** A row's one word: what it needs of the reader (its ask's press), else that it failed. */
const rowWord = (need: string | null, failed: boolean): string | null =>
  need ?? (failed ? FAILED_WORD : null);

/**
 * The tasks taken into a Mate and not started, in the order they were taken, the order they start:
 * the pill's "+N" and the chat's folded Up next rows.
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

const sameChange = (
  a: { readonly repo: string; readonly number: number } | null | undefined,
  b: { readonly repo: string; readonly number: number },
) => a != null && a.repo === b.repo && a.number === b.number;

const keyOf = (change: { readonly repo: string; readonly number: number }) =>
  `${change.repo}#${String(change.number)}`;

const SEAT_ORDER: Record<CrewMemberKind, number> = { lead: 0, writer: 1, reader: 2 };

/** A seat's state, as a face wears it: asking wins over working. */
const seatState = (seat: MateBarSeat): CrewFaceState =>
  seat.asks ? "asks" : seat.working ? "working" : "idle";

/** A crewmate in one of the Mate's crews, as the Mate's cluster draws it. */
export interface MateCrewsClusterSeat {
  readonly handle: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  readonly kind: CrewMemberKind;
  readonly state: CrewFaceState;
}

/**
 * The Mate's one cluster: every crewmate of its crews (given in the order they were made) once,
 * the first crew's lead first, then each crew's seats in the order the work flows (lead, builders,
 * reviewers). The pill, the menu's row and the conversation's record row all draw this.
 */
export function mateCrewsCluster(
  crews: ReadonlyArray<ReadonlyArray<MateCrewsClusterSeat>>,
  state?: { readonly working: boolean; readonly asks: boolean },
): CrewCluster {
  return crewCluster(
    // A copy, so the sort leaves the input be; `toSorted` is not in Hermes.
    crews.flatMap((seats) => [...seats].sort((a, b) => SEAT_ORDER[a.kind] - SEAT_ORDER[b.kind])),
    state,
  );
}

/**
 * The Mate's crews on the pill, in the order they were made, each crewmate in seat order and
 * working where its crew's run or its own piece works; and their one cluster. `null` while it has
 * none.
 */
function crewsOf(
  crews: ReadonlyArray<MateBarCrewInput>,
  pieces: ReadonlyArray<MateBarBuilderPiece>,
): MateBarCrews | null {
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
  const everyone = drawn.flatMap((crew) => crew.seats);
  const cluster = mateCrewsCluster(
    drawn.map((crew) => crew.seats.map((seat) => ({ ...seat, state: seatState(seat) }))),
    {
      working: drawn.some((crew) => crew.doing.kind === "at-work"),
      asks: false,
    },
  );
  const names = [...new Map(everyone.map((seat) => [seat.handle, seat.name])).values()];
  return { crews: drawn, cluster, names };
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
  const crew = crews === null ? null : crewsOf(crews, input.builderWork);
  const run = crew?.crews.find((row) => row.doing.kind === "at-work");
  const runDoing = run?.doing.kind === "at-work" ? run.doing : null;
  const runAsks = run?.seats.some((seat) => seat.asks) === true;
  const runRow = (
    row: Omit<MateBarRow, "crew" | "waits" | "word">,
    waits: boolean,
    word: string | null,
  ): MateBarRow =>
    run === undefined || runDoing === null
      ? { ...row, crew: null, waits, word }
      : {
          ...row,
          crew: { name: run.name, seats: run.seats, meter: runDoing.meter },
          waits: waits || runAsks,
          word: word ?? (runAsks ? NEEDS_YOU_WORD : null),
        };
  const pieceCrew = (piece: MateBarBuilderPiece): MateBarRow["crew"] => ({
    name: piece.crewName,
    seats: [builderPieceSeat(piece)],
    meter: null,
  });
  const mine = (tasks ?? []).filter((task) => task.taker?.mateProjectId === mateProjectId);
  const runTask = mine.find((task) => runDoing?.task.id != null && task.id === runDoing.task.id);
  // The Mate's Drafts and changes are the open Work rows HQ lists as its own, at their state's stop,
  // with HQ's ask of the reader.
  const drafted = workUntoldByHolders(input.openWork ?? [], input.changes ?? []).flatMap(
    (work): ReadonlyArray<MateBarRow> => {
      const stop = STOP_OF[work.state];
      const change = work.change;
      if (stop === undefined || change === null || work.mate !== mateProjectId) return [];
      const failed = work.failed.length > 0;
      const waits = work.ask !== null;
      const row = {
        key: keyOf(change),
        title: work.title,
        note: null,
        stop,
        number: change.number,
        ...(failed ? { failed: true } : {}),
        open: { kind: "change", ...change },
      } as const;
      const word = rowWord(work.ask === null ? null : workNeedWord(work.ask.kind), failed);
      if (sameChange(runTask?.change, change)) return [runRow(row, waits, word)];
      const piece = input.builderWork.find((each) => sameChange(each.draft, change));
      return [{ ...row, waits, word, crew: piece === undefined ? null : pieceCrew(piece) }];
    },
  );
  // HQ holds a task taken into the Mate as its Work in making before it starts; it waits its turn
  // as the "+N", never as a row.
  const upNext = tasks === null ? [] : upNextOnMate(tasks, mateProjectId);
  const waitingTurn = new Set(upNext.map((task) => task.id));
  // A started task HQ holds as the Mate's Work with no Draft yet is a row of its own, with HQ's ask
  // of the reader and its failure: its crew builds it.
  const started = (input.openWork ?? []).flatMap((work): ReadonlyArray<MateBarRow> => {
    const stop = STOP_OF[work.state];
    if (stop === undefined || work.task === null || work.change !== null) return [];
    if (work.mate !== mateProjectId || waitingTurn.has(work.task)) return [];
    const failed = work.failed.length > 0;
    const asks = work.ask !== null;
    const row = {
      key: `task:${work.task}`,
      title: work.title,
      note: null,
      stop,
      ...(failed ? { failed: true } : {}),
    } as const;
    const word = rowWord(work.ask === null ? null : workNeedWord(work.ask.kind), failed);
    if (work.task !== runTask?.id)
      return [{ ...row, waits: asks, word, crew: null, open: { kind: "task", taskId: work.task } }];
    return [runRow({ ...row, open: { kind: "crew-run" } }, asks, word)];
  });
  // The row the crew's run works: its task's Draft, else its task's own row.
  const runChange = runTask?.change ?? null;
  const runCarrier =
    runTask === undefined
      ? null
      : runChange !== null && drafted.some((row) => row.key === keyOf(runChange))
        ? keyOf(runChange)
        : started.some((row) => row.key === `task:${runTask.id}`)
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
              note: null,
              stop: 1,
              open: { kind: "crew-run" },
            },
            false,
            null,
          ),
        ];
  const pieces = input.builderWork.flatMap((piece): ReadonlyArray<MateBarRow> =>
    piece.draft === undefined
      ? [
          {
            key: `piece:${piece.task.id}`,
            title: piece.task.title,
            note: null,
            stop: 1,
            waits: false,
            word: null,
            crew: pieceCrew(piece),
            open: { kind: "piece", taskId: piece.task.id },
          },
        ]
      : [],
  );
  // The Board's Backlog, as the Board files it: nobody has taken a task HQ holds not started.
  const untaken = (tasks ?? []).filter((task) => taskNotStarted(task));
  const whole =
    tasks !== null && input.openWork !== null && input.changes !== null && crews !== null;
  // The row the crew's run works leads In progress.
  const runKey = runAlone[0]?.key ?? runCarrier;
  const atStop1 = [
    ...started.filter((row) => row.stop === 1),
    ...runAlone,
    ...pieces,
    ...drafted.filter((row) => row.stop === 1),
  ];
  const release: MateBarRelease = input.release.releasing
    ? { kind: "releasing", tag: input.release.tag, progress: input.release.progress }
    : input.release.failed
      ? { kind: "failed", tag: input.release.tag }
      : input.release.offered && input.release.carries > 0
        ? { kind: "ready", count: input.release.carries, tag: input.release.tag }
        : { kind: "none" };
  return {
    board: tasks === null ? null : untaken.length,
    inProgress: whole
      ? [
          ...atStop1.filter((row) => row.key === runKey),
          ...atStop1.filter((row) => row.key !== runKey),
        ]
      : null,
    inReview: whole
      ? [...started.filter((row) => row.stop === 2), ...drafted.filter((row) => row.stop === 2)]
      : null,
    queued: upNext.length,
    crew,
    version: input.live,
    release,
  };
}

/**
 * The version the pill's chip shows: the coming one, worn busy, while a release runs; else the one
 * production runs; `null` where nothing runs there and nothing is on its way.
 */
export function barVersion(
  bar: Pick<MateBar, "version" | "release">,
): { readonly tag: string; readonly coming: boolean } | null {
  if (bar.release.kind === "releasing" && bar.release.tag !== null) {
    return { tag: bar.release.tag, coming: true };
  }
  return bar.version === null ? null : { tag: bar.version, coming: false };
}

/**
 * The site a work of the Mate answers at, where one does: its Draft's (or its Preview's) address
 * that serves. What its row's open-in-panel press opens; `undefined` while none answers.
 */
export function workSiteOf<
  Address extends Pick<AppAddress, "place" | "answers" | "mate" | "change">,
>(
  addresses: ReadonlyArray<Address>,
  mateProjectId: string,
  change: { readonly repo: string; readonly number: number },
): Address | undefined {
  return addresses.find(
    (address) =>
      (address.place === "draft" || address.place === "preview") &&
      address.mate?.projectId === mateProjectId &&
      address.change?.repo === change.repo &&
      address.change.number === change.number &&
      offered(address),
  );
}

const plural = (count: number, one: string, many: string) =>
  `${String(count)} ${count === 1 ? one : many}`;

/** The app bar's own words; the stops' names are `WORK_PHASE_WORDS`'. */
export const MATE_BAR_WORDS = {
  board: "Board",
  /** Where Board's press leads, past its word: the project's tasks, and how many nobody has taken. */
  boardSaid: (count: number) =>
    `Board: all tasks of this project${count === 0 ? "" : `, ${String(count)} nobody has taken`}`,
  mateSaid: (mateName: string) => `${mateName}'s work`,
  stopSaid: (stop: string, count: number, queued: number) =>
    count === 0 && queued === 0
      ? stop
      : `${stop}, ${String(count)}${queued === 0 ? "" : `, and ${String(queued)} up next`}`,
  queuedSaid: (queued: number) =>
    `${plural(queued, "taken task waits its", "taken tasks wait their")} turn`,
  /** The crews' cluster: whose crews, then every crewmate in it. */
  crewsSaid: (mateName: string, names: ReadonlyArray<string>) =>
    `${mateName}'s crews: ${names.join(", ")}`,
  crews: (mateName: string) => `${mateName}'s crews`,
  /** The crews' popover's foot: the Crew tab itself. */
  crewTab: "Crew tab",
  /**
   * Where the project's press leads, its settings, named with the project as the press folds its
   * name away; then the version production runs.
   */
  projectSaid: (
    projectName: string,
    version: { readonly tag: string; readonly coming: boolean } | null,
  ) =>
    version === null
      ? `${projectName} settings`
      : version.coming
        ? `${projectName} settings, releasing ${version.tag}`
        : `${projectName} settings, ${version.tag} is live`,
  release: "Release",
  releaseSaid: (tag: string | null, count: number) =>
    `Puts ${tag ?? "the next version"} on production: ${plural(count, "merged change", "merged changes")}.`,
  releasingSaid: (tag: string | null, progress: { done: number; total: number } | null) =>
    `Releasing ${tag ?? "the next version"}${progress === null ? "" : `, ${String(progress.done)} of ${String(progress.total)}`}`,
  releaseFailed: "Release failed",
  releaseFailedSaid: (tag: string | null) => `Release ${tag ?? ""} failed`.replace("  ", " "),
  sidePanel: "Side panel",
  back: (mateName: string) => `Back to ${mateName}`,
  /** A crewmate's chip in its own conversation: who, and in which crew. */
  crewmateSaid: (name: string, crewName: string) => `${name}, in ${crewName}`,
  openItsSite: "Open its site",
  /** The chip's popover: the crewmate's page in the Crew tab. */
  crewmatePage: (name: string) => `${name}'s page`,
  /** The chip's popover: this crewmate starts fresh, keeping its job and its work. */
  clearThisConversation: "Clear this conversation",
  /** The Mate popover's head: the Mate's settings page, under its project's Mates tab. */
  openSettings: (mate: string) => `Open ${mate}’s settings`,
  /** Marks the Mate's conversation unread for this person. */
  markUnread: "Mark as unread",
  /** The Mate's own start-over: its conversation archived, a fresh one in its place. */
  startFresh: "Archive and start fresh",
  showInConversation: "Show it in the conversation",
  piecesIn: (done: number, total: number) => `${String(done)} of ${String(total)} pieces are in`,
} as const;
