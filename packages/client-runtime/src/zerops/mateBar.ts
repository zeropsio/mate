/**
 * What a Mate's app bar says, part by part: the Board's tasks nobody has taken, the Mate's work at
 * In progress and In review (chat work included), the taken tasks waiting their turn on it, its
 * crew at work, the version production runs, and the release waiting for production.
 *
 * Pure: the pill draws this answer and computes none of it.
 */
import type { CrewTask, Crewmate } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { nextOnItsMate, type HqAppTask } from "@t3tools/shared/hqIntake";

import { offered } from "./addressAnswers.ts";
import type { AppAddress } from "./appAddresses.ts";

/** The two stops a Mate's own work stands at on the pill: In progress (1) and In review (2). */
export type BarStop = 1 | 2;

/** One of the Mate's open works with a Work key (a Draft, a change), as its standing places it. */
export interface MateBarWork {
  readonly key: string;
  readonly stop: BarStop;
  /** It waits on the reader. */
  readonly waits: boolean;
}

/** A task of the application as the bar reads it. */
export type MateBarTask = Pick<HqAppTask, "id" | "state" | "startedAt" | "taker" | "change">;

/** A seat of the Mate's crew, the lead first. */
export interface MateBarSeat {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  readonly lead: boolean;
  /** It works now, or its copy is being made: a spinner in its face's corner. */
  readonly working: boolean;
  /** Something of it waits on the reader: its face wears the asking mood, and never folds away. */
  readonly asks: boolean;
}

export interface MateBarCrewInput {
  readonly name: string;
  /** The task its run works; `null` while the crew is free. */
  readonly task: { readonly id: string | null; readonly title: string } | null;
  /** Its pieces in the Mate's code, of all; `null` before a plan. */
  readonly meter: { readonly done: number; readonly total: number } | null;
  readonly seats: ReadonlyArray<MateBarSeat>;
}

/**
 * A builder's own piece on its way to a Draft, or one an open Draft of the Mate's carries
 * (`builderPieces`, `drafted`), with the crew the builder sits in.
 */
export interface MateBarBuilderPiece {
  readonly crewName: string;
  readonly task: Pick<CrewTask, "id" | "state">;
  readonly builder: Pick<Crewmate, "handle" | "displayName" | "tint">;
  /** Its Draft is open and counts in the Mate's work: the piece adds its builder's face, no count. */
  readonly drafted?: true | undefined;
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
  readonly tasks: ReadonlyArray<MateBarTask>;
  readonly works: ReadonlyArray<MateBarWork>;
  /** The Mate's work in its own copies that is no Draft yet: chat work before a Draft. */
  readonly looseWork: number;
  /**
   * Its builders' own pieces on their way to a Draft and those its open Drafts carry
   * (`builderPieces`): a builder's work is the Mate's.
   */
  readonly builderWork: ReadonlyArray<MateBarBuilderPiece>;
  readonly crew: MateBarCrewInput | null;
  /** The version production runs; `null` where nothing runs there yet. */
  readonly live: string | null;
  readonly release: MateBarReleaseInput;
}

export interface MateBarStop {
  readonly count: number;
  readonly waits: boolean;
}

export interface MateBarCrew {
  readonly name: string;
  /** The task its run works; `null` where the faces are builders at work on their own pieces. */
  readonly task: { readonly id: string | null; readonly title: string } | null;
  readonly meter: { readonly done: number; readonly total: number } | null;
  /** Lead first. */
  readonly seats: ReadonlyArray<MateBarSeat>;
  /** The one face the stack folds to: whoever asks first, else the lead. */
  readonly keep: string;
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
  /** Tasks on the Board nobody has taken. */
  readonly board: number;
  readonly inProgress: MateBarStop;
  readonly inReview: MateBarStop;
  /** Taken into this Mate and not started: waiting their turn. */
  readonly queued: number;
  /**
   * The crew at work: its run's seats, else its builders at work on their own pieces; `null` while
   * neither is, or the Mate has no crew.
   */
  readonly crew: MateBarCrew | null;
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

/** A builder at its own piece as the pill's stack seats it: its corner spins while it builds or checks. */
export function builderPieceSeat({ task, builder }: MateBarBuilderPiece): MateBarSeat {
  return {
    handle: builder.handle,
    name: builder.displayName,
    tint: builder.tint,
    lead: false,
    working: task.state === "working" || task.state === "checking",
    asks: false,
  };
}

/**
 * The builders at work on their own pieces, or whose pieces wait in the Mate's open Drafts, as one
 * crew on the pill, each builder once, in the order of its oldest piece, working where any of its
 * pieces works; `null` while there are none.
 */
function builderCrew(pieces: ReadonlyArray<MateBarBuilderPiece>): MateBarCrew | null {
  const seats = new Map<string, MateBarSeat>();
  for (const piece of pieces) {
    const seat = builderPieceSeat(piece);
    const held = seats.get(seat.handle);
    seats.set(
      seat.handle,
      held === undefined ? seat : { ...held, working: held.working || seat.working },
    );
  }
  const all = [...seats.values()];
  const [first] = all;
  return first === undefined
    ? null
    : { name: pieces[0]?.crewName ?? "", task: null, meter: null, seats: all, keep: first.handle };
}

const workKey = (change: { readonly repo: string; readonly number: number }) =>
  `${change.repo}#${String(change.number)}`;

export function mateBar(input: MateBarInput): MateBar {
  const { mateProjectId, works, crew } = input;
  const mine = input.tasks.filter((task) => task.taker?.mateProjectId === mateProjectId);
  const board = input.tasks.filter(
    (task) => UNTAKEN.has(task.state) && (task.taker ?? null) === null,
  ).length;
  const queued = upNextOnMate(input.tasks, mateProjectId).length;
  const keys = new Set(works.map((work) => work.key));
  // A started task with no open work of its own yet is In progress by itself: its crew builds it.
  const building = mine.filter(
    (task) =>
      AT_WORK.has(task.state) &&
      !nextOnItsMate(task) &&
      (task.change === null || !keys.has(workKey(task.change))),
  );
  const crewAsks =
    crew?.task != null && crew.seats.some((seat) => seat.asks) ? crew.task.id : undefined;
  const stopOf = (stop: BarStop, extra: number, extraWaits: boolean): MateBarStop => {
    const here = works.filter((work) => work.stop === stop);
    return {
      count: here.length + extra,
      waits: extraWaits || here.some((work) => work.waits),
    };
  };
  const release: MateBarRelease = input.release.releasing
    ? { kind: "releasing", tag: input.release.tag, progress: input.release.progress }
    : input.release.failed
      ? { kind: "failed", tag: input.release.tag }
      : input.release.offered && input.release.carries > 0
        ? { kind: "ready", count: input.release.carries, tag: input.release.tag }
        : { kind: "none" };
  // A free crew is not at work: no faces, but those of its builders at work on their own pieces.
  const atWork = crew !== null && crew.task !== null ? { ...crew, task: crew.task } : null;
  const keep = atWork?.seats.find((seat) => seat.asks) ?? atWork?.seats[0];
  return {
    board,
    inProgress: stopOf(
      1,
      building.length +
        input.looseWork +
        input.builderWork.filter((piece) => piece.drafted !== true).length,
      building.some((task) => task.id === crewAsks),
    ),
    inReview: stopOf(2, 0, false),
    queued,
    crew:
      atWork === null || keep === undefined
        ? builderCrew(input.builderWork)
        : {
            name: atWork.name,
            task: atWork.task,
            meter: atWork.meter,
            seats: atWork.seats,
            keep: keep.handle,
          },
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

/** The app bar's own words; the stops' names are `STOP_WORDS`'. */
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
  crewSaid: (crewName: string, names: ReadonlyArray<string>) => `${crewName}: ${names.join(", ")}`,
  openCrewTab: "Open the Crew tab",
  /** The crew picture's first group; the others are `CREW_KIND_WORDS`'. */
  leads: "Leads",
  /** The person, where a finished piece comes to them for review. */
  you: "You",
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
  crewmateSaid: (name: string, mateName: string, crewName: string) =>
    `${name}, in ${mateName}'s ${crewName}`,
  openItsSite: "Open its site",
  editCrewmate: (name: string) => `Edit ${name}`,
  clearConversation: "Clear its conversation",
  /** The Mate's own start-over: its conversation archived, a fresh one in its place. */
  startFresh: "Archive and start fresh",
  showInConversation: "Show it in the conversation",
  piecesIn: (done: number, total: number) => `${String(done)} of ${String(total)} pieces are in`,
} as const;
