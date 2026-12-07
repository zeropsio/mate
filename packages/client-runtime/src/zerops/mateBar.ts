/**
 * What a Mate's app bar says, part by part: the Board's tasks nobody has taken, the Mate's work at
 * In progress and In review as the rows its popover lists (chat work, started tasks and builders'
 * pieces included), the taken tasks waiting their turn on it, its crews as one cluster of their
 * crewmates and each crew's line-up, the version production runs, and the release waiting for
 * production.
 *
 * Pure: the pill and its popovers draw this answer and compute none of it. A stop's count is the
 * number of its rows, and neither stands before the reads it comes from are whole.
 */
import type { CrewMemberKind, CrewTask, Crewmate, ThreadId } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { nextOnItsMate, type HqAppTask } from "@t3tools/shared/hqIntake";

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
import { FAILED_WORD, NEEDS_YOU_WORD, WORK_GROUP_WORDS } from "./phaseWords.ts";

/** The two stops a Mate's own work stands at on the pill: In progress (1) and In review (2). */
export type BarStop = 1 | 2;

/** One of the Mate's open works with a Work key (a Draft, a change), as its standing places it. */
export interface MateBarWork {
  readonly change: { readonly repo: string; readonly number: number };
  readonly title: string;
  readonly stop: BarStop;
  /** It waits on the reader. */
  readonly waits: boolean;
  /** What it needs of the reader, as one word ("Answer", "Accept", "Merge"); `null`: nothing. */
  readonly need: string | null;
  readonly failed?: boolean | undefined;
}

/** A task of the application as the bar reads it. */
export type MateBarTask = Pick<
  HqAppTask,
  "id" | "title" | "state" | "startedAt" | "taker" | "change"
>;

/** Work in the Mate's own copies that is no Draft yet (the Mate's inventory). */
export interface MateBarLooseWork {
  readonly key: string;
  readonly branch: string;
  /** The Board task whose work it is, where the inventory names one. */
  readonly taskId?: string | undefined;
  /** A crew's own copy or branch (`isCrewWork`): the crew tells it, it is no row of the Mate's. */
  readonly crew?: boolean | undefined;
}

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
  /** The Mate's works with a Draft or change, by their standing; `null` until read. */
  readonly works: ReadonlyArray<MateBarWork> | null;
  readonly looseWork: ReadonlyArray<MateBarLooseWork>;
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
  /** A started task with no Draft yet: the task on the Board. */
  | { readonly kind: "task"; readonly taskId: string }
  /** Work in the Mate's copies that is no Draft yet: the Code tab. */
  | { readonly kind: "code" };

/** One work of the Mate's, as its popover lists it and its stop counts it. */
export interface MateBarRow {
  readonly key: string;
  readonly title: string;
  readonly stop: BarStop;
  /** It waits on the reader: its word and mark in the attention ink. */
  readonly waits: boolean;
  readonly failed?: boolean | undefined;
  readonly number?: number | undefined;
  /** The one word at its end: what it needs of the reader, or what it is while no Draft. */
  readonly word: string | null;
  /** A quiet second fact after its title (a branch); `null`: none. */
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
  /** Tasks on the Board nobody has taken; `null` until the tasks are read. */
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

/** States of a task nobody holds, still to be done. */
const UNTAKEN = new Set<HqAppTask["state"]>(["queued", "held"]);
/** States of a task its taker works, or will. */
const AT_WORK = new Set<HqAppTask["state"]>([
  "taken",
  "assigned",
  "working",
  "waiting",
  "stopping",
]);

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
 * says it), and opens its conversation in this crew.
 */
export function mateBarSeats(
  crewmates: ReadonlyArray<
    Pick<Crewmate, "handle" | "displayName" | "tint" | "kind" | "currentThreadId">
  >,
  moods: ReadonlyArray<{ readonly handle: string; readonly state: string }>,
  asking: ReadonlySet<string>,
): ReadonlyArray<MateBarSeat> {
  return crewmates.map((crewmate) => {
    const mood = moods.find((row) => row.handle === crewmate.handle)?.state;
    return {
      handle: crewmate.handle,
      name: crewmate.displayName,
      tint: crewmate.tint,
      kind: crewmate.kind,
      working: mood === "working" || mood === "coming",
      asks: mood === "asks" || asking.has(crewmate.handle),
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

/** Where a crewmate's face in the crews' popover goes: its conversation in that crew, or its page. */
export type MateBarSeatOpen =
  | { readonly kind: "conversation"; readonly thread: ThreadId }
  | { readonly kind: "page"; readonly handle: string; readonly crewId: string };

/**
 * A face's press in a crew's block: that crewmate's conversation in that crew; one with no
 * conversation there yet opens its page in the Crew tab instead, so no face is a dead press.
 */
export function mateBarSeatOpens(crew: MateBarCrew, handle: string): MateBarSeatOpen {
  const chat = crew.seats.find((seat) => seat.handle === handle)?.chat ?? null;
  return chat === null
    ? { kind: "page", handle, crewId: crew.id }
    : { kind: "conversation", thread: chat };
}

export function mateBar(input: MateBarInput): MateBar {
  const { mateProjectId, tasks, works, crews } = input;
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
  const drafted = (works ?? []).map((work): MateBarRow => {
    const row = {
      key: keyOf(work.change),
      title: work.title,
      note: null,
      stop: work.stop,
      number: work.change.number,
      ...(work.failed === true ? { failed: true } : {}),
      open: { kind: "change", ...work.change },
    } as const;
    const word = work.failed === true ? FAILED_WORD : work.need;
    if (sameChange(runTask?.change, work.change)) return runRow(row, work.waits, word);
    const piece = input.builderWork.find((each) => sameChange(each.draft, work.change));
    return {
      ...row,
      waits: work.waits,
      word,
      crew: piece === undefined ? null : pieceCrew(piece),
    };
  });
  // A started task with no open work of its own yet is In progress by itself: its crew builds it.
  const startedTasks = mine.filter(
    (task) =>
      AT_WORK.has(task.state) &&
      !nextOnItsMate(task) &&
      !(works ?? []).some((work) => sameChange(task.change, work.change)),
  );
  // Work in the Mate's copies the inventory names as a started task's is that task's row: one work.
  const startedIds = new Set(startedTasks.map((task) => task.id));
  const ofTask = (work: MateBarLooseWork) =>
    work.taskId !== undefined && startedIds.has(work.taskId);
  const unpublished = new Set(input.looseWork.filter(ofTask).map((work) => work.taskId));
  const started = startedTasks.map((task): MateBarRow => {
    const row = { key: `task:${task.id}`, title: task.title, note: null, stop: 1 } as const;
    const state = unpublished.has(task.id) ? WORK_GROUP_WORDS.notDraftYet : null;
    if (task !== runTask)
      return {
        ...row,
        waits: false,
        word: state,
        crew: null,
        open: { kind: "task", taskId: task.id },
      };
    const ran = runRow({ ...row, open: { kind: "crew-run" } }, false, null);
    return { ...ran, word: ran.word ?? state };
  });
  // The crew's run for no task of the Board's, or one whose task is not read: a row of its own.
  const runAlone =
    run === undefined || runDoing === null || runTask !== undefined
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
  // Loose work no fact ties to a started task stands alone, named in words, its branch quiet. A
  // crew's own copies and branches are the crew's to tell: they are no work of the Mate's.
  const loose = input.looseWork.flatMap((work): ReadonlyArray<MateBarRow> =>
    ofTask(work) || work.crew === true
      ? []
      : [
          {
            key: `loose:${work.key}`,
            title: MATE_BAR_WORDS.looseWork,
            note: work.branch,
            stop: 1,
            waits: false,
            // Its title already says it is no Draft yet.
            word: null,
            crew: null,
            open: { kind: "code" },
          },
        ],
  );
  const untaken = (tasks ?? []).filter(
    (task) => UNTAKEN.has(task.state) && (task.taker ?? null) === null,
  );
  const whole = tasks !== null && works !== null && crews !== null;
  // The row the crew's run works leads In progress.
  const runKey =
    runAlone[0]?.key ??
    (runTask === undefined
      ? null
      : runTask.change != null &&
          (works ?? []).some((work) => sameChange(runTask.change, work.change))
        ? keyOf(runTask.change)
        : `task:${runTask.id}`);
  const atStop1 = [
    ...started,
    ...runAlone,
    ...pieces,
    ...drafted.filter((row) => row.stop === 1),
    ...loose,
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
    inReview: whole ? drafted.filter((row) => row.stop === 2) : null,
    queued: tasks === null ? 0 : upNextOnMate(tasks, mateProjectId).length,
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
  boardSaid: (count: number) =>
    count === 0 ? "Board" : `Board: ${plural(count, "task", "tasks")} nobody has taken`,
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
  projectSaid: (
    projectName: string,
    version: { readonly tag: string; readonly coming: boolean } | null,
  ) =>
    version === null
      ? projectName
      : version.coming
        ? `${projectName}, releasing ${version.tag}`
        : `${projectName}, ${version.tag} is live`,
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
  /** Work in the Mate's copies that no Draft holds and no started task claims. */
  looseWork: "Work not in a Draft yet",
  /** The Mate popover's head: the Mate's settings page, under its project's Mates tab. */
  openSettings: (mate: string) => `Open ${mate}’s settings`,
  /** Marks the Mate's conversation unread for this person. */
  markUnread: "Mark as unread",
  /** The Mate's own start-over: its conversation archived, a fresh one in its place. */
  startFresh: "Archive and start fresh",
  showInConversation: "Show it in the conversation",
  piecesIn: (done: number, total: number) => `${String(done)} of ${String(total)} pieces are in`,
} as const;
