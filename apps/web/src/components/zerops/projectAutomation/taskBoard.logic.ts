import {
  WORK_EMPTY_WORDS,
  WORK_GROUP_WORDS,
  works,
  type LiveVersion,
} from "@t3tools/client-runtime/zerops";
import {
  heldMoveStanding,
  workCellText,
  workPhase,
  workWordWithoutTurn,
  FAILED_WORD,
  showsWorkNumber,
  STOPPED_WORD,
  WORK_CARD_WORDS,
  WORK_ENDED_WORD,
  WORK_PHASE,
  WORK_PHASE_WORDS,
  type WorkStop,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { crewPiecesCounted } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { taskWorkStep } from "@t3tools/client-runtime/zerops/work/taskWork";
import {
  sameHold,
  sharedHold,
  type SharedHold,
} from "@t3tools/client-runtime/zerops/work/workStep";
/**
 * An application's Board groups tasks and changes by phase, with Backlog before work starts
 * and Done or Stopped for tasks that ended. A row says what needs attention in its phase,
 * alongside its change number. The Board's head shows its automated Mates' faces and spend
 * against its budget as a meter (`spendMeter`).
 */
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";
import { changeRoutePath, type HqChange } from "@t3tools/shared/hqChanges";
import {
  TASK_CHANGES_SINCE,
  nextOnItsMate,
  type HqAppTask,
  type HqTaskLimitsView,
  type HqTaskProgress,
} from "@t3tools/shared/hqIntake";
import { compareSemverVersions } from "@t3tools/shared/semver";
import type { HqNavigationMateTask } from "@t3tools/shared/hqStream";
import { taskWorkKey } from "@t3tools/shared/hqWork";
import type { WORK_ASK_PRESSES } from "@t3tools/client-runtime/zerops/work/workStep";
import type {
  BoardTaskOffer,
  BoardWait,
  ReleaseStanding,
  TaskSourceWrite,
  TaskWriteAction,
} from "@t3tools/client-runtime/data";
import { changeNumberLabel } from "@t3tools/client-runtime/zerops/standingTable";
import type { BoardSource, ConversationSource, MateTaskSource } from "@t3tools/contracts";

import { pullRequestName } from "~/zerops/automatedMate.logic";
import {
  stageWorkStatus,
  type ChangeStatus,
  type WorkState,
  type ChangePlacement,
} from "@t3tools/client-runtime/zerops";
import {
  answeredByItsMate,
  endedWords,
  linkedTaskStanding,
  recordStatus,
  releasedStatus,
  taskInHand,
  taskStatusTone,
  taskStatusWords,
  workedWords,
  type OpenTaskChange,
  type TaskStatus,
  type TaskTone,
} from "~/zerops/taskStatus";

import { lineChangeKey } from "../system/projectLine.logic";
import type { BoardChangeOverview, BoardChangeRow } from "./boardChanges.logic";
import type { BoardView, Predicted } from "./boardView";
import type { RowPress } from "./projectAutomation.logic";
import {
  pullRequestLink,
  workSection,
  type SheetFacts,
  type TaskLife,
  type WaitsOn,
} from "../board/taskLife.logic";

/** How many tasks Done shows until the rest are asked for, and Merged and Live at least; HQ answers more. */
export const RECENT_SHOWN = 5;

/** How far back Merged and Live show their tasks until the earlier ones are asked for: a week. */
export const LIVE_SHOWN_MS = 7 * 24 * 60 * 60 * 1000;

function countRecent(
  rows: ReadonlyArray<{ readonly endedAt?: string | null | undefined }>,
  nowMs: number,
) {
  return rows.filter(({ endedAt }) => nowMs - Date.parse(endedAt ?? "") < LIVE_SHOWN_MS).length;
}

/** The Board's lanes. */
export type Lane = "queued" | "progress" | "review" | "merged" | "live" | "done" | "stopped";

/**
 * What a taken task says once its Mate's run ended with no change of its own: its Mate replied, be
 * it the answer or a question back, and the reader's Mark done waits.
 */
export const TASK_REPLIED = "Replied";

/** Backlog, the change phases, then the two outcomes for tasks that ended. */
export const LANES: ReadonlyArray<{ readonly id: Lane; readonly name: string }> = [
  { id: "queued", name: WORK_PHASE_WORDS[0] },
  { id: "progress", name: WORK_PHASE_WORDS[1] },
  { id: "review", name: WORK_PHASE_WORDS[2] },
  { id: "merged", name: WORK_PHASE_WORDS[3] },
  { id: "live", name: WORK_PHASE_WORDS[4] },
  { id: "done", name: WORK_ENDED_WORD },
  { id: "stopped", name: STOPPED_WORD },
];

/** A lane of ended tasks, which shows its latest few until the rest are asked for (`Board.shown`). */
export const isEndedLane = (lane: Lane): boolean =>
  lane === "merged" || lane === "live" || lane === "done" || lane === "stopped";

const LANE_NAME = Object.fromEntries(LANES.map((lane) => [lane.id, lane.name])) as Readonly<
  Record<Lane, string>
>;

/** The lane a status stands in: its stop's, whether or not it waits on the reader. */
export function laneOf(status: TaskStatus, standing?: WorkState): Lane {
  return workLane(status, workSection(taskWorkStep(status, standing)));
}

function workLane(status: TaskStatus, state: WorkState): Lane {
  switch (state) {
    case "notStarted":
      return "queued";
    case "checked":
      return "review";
    case "merged":
      return "merged";
    case "live":
      return "live";
    case "ended":
      return status === "closed" || status === "stopped" ? "stopped" : "done";
    case "making":
      return "progress";
  }
}

/** Who has a task: a Mate of the pool, or a person and their own Mate. */
export type BoardHolder =
  | { readonly kind: "pool"; readonly projectId: string; readonly name: string | null }
  | {
      readonly kind: "person";
      readonly userId: string;
      /** What every surface calls them; "you" for the reader. */
      readonly name: string;
      /** Their name as the member list says it, for their face; `null` where it says none. */
      readonly called: string | null;
      readonly projectId: string;
      /** Their Mate's name, where the reader's list holds it. */
      readonly mate: string | null;
    };

/** Where a task came from, as its row says it, and the way there where there is one. */
export interface BoardOrigin {
  /** What sent it to the Board: a person's put (a conversation's or the Board's own), else its source. */
  readonly kind: MateTaskSource["kind"] | null;
  readonly words: string;
  /** Who put it, for a person's Put on board or New task: "you", their name; `null` otherwise. */
  readonly putBy: string | null;
  /** Their Zerops user id, for their face; `null` where no person put it. */
  readonly putter: string | null;
  /** Whose chat it was put from, where the reader's list holds that Mate: its name; else `null`. */
  readonly chat: string | null;
  /** Said in full where there is room, and to a screen reader: whose chat a Put on board came from. */
  readonly full: string;
  /** Its address outside Mate (an issue, a webhook's page). */
  readonly url: string | null;
  /** The conversation it was put from, where the reader can open its Mate. */
  readonly conversation: {
    readonly mateProjectId: string;
    readonly conversationId: string;
  } | null;
}

/** One task a row's task needs, as its row says it. */
export interface BoardNeed {
  readonly taskId: string;
  /** Its title as HQ names it, else as the Board's read holds it; `null` where neither does. */
  readonly title: string | null;
  readonly state: "waiting" | "met" | "broken";
  /** A broken need's outcome ("failed", "stopped" or "dropped"), when known. */
  readonly ended: string | null;
}

/** A task the Board names beside another: one that waits for it. */
export interface BoardTaskRef {
  readonly taskId: string;
  readonly title: string;
}

/** One moment of a task, as its history says it: what happened, and how long ago. */
export interface BoardEvent {
  readonly kind: "put" | "taken" | "handed" | "asked" | "answered" | "ready" | "edited" | "ended";
  readonly words: string;
  /** "4m ago", "2d ago". */
  readonly at: string;
}

export interface BoardRow {
  readonly id: string;
  readonly lane: Lane;
  /** The Work section HQ stands it in: where its line is lit (`workLine`). */
  readonly work: WorkState;
  readonly status: TaskStatus;
  readonly linkedStanding?: WorkState | undefined;
  readonly title: string;
  readonly origin: BoardOrigin;
  readonly holder: BoardHolder | null;
  /** Its place in the queue while queued. */
  readonly position: number | null;
  /** Its state in words where the lane does not say it ("Taken by Ana", "Failed"); `null`: none. */
  readonly state: string | null;
  /** Whom its Mate asks while it waits on a person: "you", or the person who put it. */
  readonly asks: string | null;
  /** Whose and how long or when (`time`): "Sol · 12m", "Lark · 6d", "Pim · 3h ago", "4m". */
  readonly who: string;
  /**
   * How long or when alone: queued for "4m", its holder has had it for "12m", it ended "3h ago";
   * empty where not known.
   */
  readonly time: string;
  /**
   * Its row's end while no press is due: how long it has been queued or held, or since it ended,
   * short ("4m", "3h", "2d"); empty where not known.
   */
  readonly age: string;
  readonly endedAt?: string | undefined;
  /** How long its pool Mate reports it worked ("9m"), which is not how long it has had it; `null`: none. */
  readonly worked: string | null;
  readonly cost: string;
  /** Its conversation in Mate, as an in-app path; `null` while none. */
  readonly route: string | null;
  /** The conversation of the person's Mate it was taken into, where the reader's page holds it. */
  readonly conversationId?: string | undefined;
  /**
   * A task a person took whose brief still waits in their Mate's conversation behind the turn under
   * way, as HQ says it (`nextOnItsMate`). `laneState` calls this Up next.
   */
  readonly briefQueued: boolean;
  readonly atWork: boolean;
  readonly answered: boolean;
  /** HQ's identities of the task's linked changes, including where its door links to GitHub. */
  readonly changeKeys?: ReadonlyArray<string> | undefined;
  /** Merged and waiting for production, its changes run on the stage, as HQ's positions say. */
  readonly onStage?: boolean | undefined;
  /**
   * Its work: its change in Mate, whether or not GitHub mirrors it; else, for a task with only a
   * pull request on GitHub, that pull request; `null` where it made neither.
   */
  readonly change: {
    readonly label: string;
    /** As its row's line says it, in the grammar of every change's row: "#14", or "PR #358". */
    readonly said: string;
    readonly href: string;
    readonly external: boolean;
    /** Its change in Mate, which its sheet is: absent for a pull request on GitHub alone. */
    readonly work?: { readonly repo: string; readonly number: number } | undefined;
  } | null;
  /** Its change's pull request on GitHub, where GitHub mirrors it ("PR #386"); `null`: none. */
  readonly pullRequest: SheetFacts["pullRequest"];
  /** Why it failed or stopped, as its Mate or the person who stopped it said; `null`: not said. */
  readonly why: string | null;
  /** What its Mate asks, while it waits on a person's answer; `null`: it asks nothing. */
  readonly question: string | null;
  /**
   * Its putter answers it here, in its row: a task put on the Board itself, which has no chat. A
   * task put from a conversation is answered on its card in that chat, never here.
   */
  readonly answer?: BoardWait | undefined;
  /** The tasks it needs, each with where that need stands; none for most. */
  readonly needs: ReadonlyArray<BoardNeed>;
  /** Its needs that broke: what Drop the need offers to drop. */
  readonly broken: ReadonlyArray<BoardNeed>;
  /** The Board's tasks that wait for this one. */
  readonly waiters: ReadonlyArray<BoardTaskRef>;
  /**
   * HQ's Work ask of the reader on the task itself, before any change (`retry`: let its Mate try
   * a failed run again); absent: it asks nothing of them.
   */
  readonly need?: keyof typeof WORK_ASK_PRESSES | undefined;
  /** Its brief, as its Mate gets it; `null` where HQ answered none. */
  readonly brief: string | null;
  /** What its Mate said it did once it was done, for everyone; `null`: it said nothing, or not yet. */
  readonly result: string | null;
  /** What happened to it so far, oldest first (`historyOf`). */
  readonly history: ReadonlyArray<BoardEvent>;
  /**
   * A taken task's crew, as its Mate last told HQ: where it stands and its count of pieces, the
   * Mate it works in, and whether that Mate opens for the reader, whose press then leads to its
   * Crew tab; `null` where its Mate told none.
   */
  readonly crew: {
    readonly state: HqTaskProgress["state"];
    readonly done: number;
    readonly total: number;
    readonly projectId: string;
    readonly opens: boolean;
  } | null;
}

/** A Mate HQ hands no task while the change of its last one waits for review. */
export interface BlockedMate {
  readonly projectId: string;
  /** Its change in Mate, else its pull request on GitHub. */
  readonly change: NonNullable<BoardRow["change"]>;
}

export interface Board {
  /** Each lane's rows: Queued by place, Done the latest first (the board shows the first few). */
  readonly lanes: Readonly<Record<Lane, ReadonlyArray<BoardRow>>>;
  /**
   * Its Mates HQ holds on their last task's open change (`heldOnItsChange`): HQ gives them no task
   * until it is merged or closed.
   */
  readonly blocked: ReadonlyArray<BlockedMate>;
  /**
   * How many rows each ended lane shows until the rest are asked for: Merged and Live, the tasks
   * that merged this week (`LIVE_SHOWN_MS`); Done, its latest few (`RECENT_SHOWN`).
   */
  readonly shown: Readonly<Record<"merged" | "live" | "done" | "stopped", number>>;
}

/** "4m", "3h", "2d": an age as the board's numbers column shows it. */
function shortAge(fromIso: string | null, nowMs: number): string {
  const from = fromIso === null ? Number.NaN : Date.parse(fromIso);
  if (!Number.isFinite(from)) return "—";
  const minutes = Math.max(0, Math.floor((nowMs - from) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${String(minutes)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)}h`;
  return `${String(Math.floor(hours / 24))}d`;
}

const DOLLARS = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** A cost as the board says it; "—" where its Mate reported none. */
export function costWords(usd: number | null | undefined): string {
  if (usd == null) return "—";
  if (usd > 0 && usd < 0.005) return "<$0.01";
  return DOLLARS.format(usd);
}

/** Where a task's link opens inside Mate: its path, where it was made for Mate's own address. */
export function taskRoute(link: string | null): string | null {
  if (link === null || !link.startsWith(`${DEFAULT_HOSTED_APP_URL}/`)) return null;
  return link.slice(DEFAULT_HOSTED_APP_URL.length);
}

/**
 * Where a task's conversation opens inside Mate, as an in-app path. A task a person took opens at
 * its card (`?task=`): in the conversation of their Mate it was taken into, where this page holds
 * it; else where HQ's link leads, their Mate (`/mate/<project>`), whose main conversation every Take
 * goes into and which hands the card on to it. Every other task opens where HQ's link leads
 * (`taskRoute`).
 */
export function taskConversationRoute(
  task: Pick<HqAppTask, "id" | "link" | "taker">,
  carried: TakenConversationAt | undefined,
): string | null {
  if (task.taker?.kind !== "person") return taskRoute(task.link);
  const atCard = `?task=${encodeURIComponent(task.id)}`;
  if (carried !== undefined)
    return `/${encodeURIComponent(carried.environmentId)}/${encodeURIComponent(carried.conversationId)}${atCard}`;
  const route = taskRoute(task.link);
  return route === null ? null : `${route}${atCard}`;
}

/**
 * The change in Mate a Board task's sheet is, wherever it opens — the Board's page, beside a
 * conversation: one piece of work, one sheet, its change's with the task's facts and folds; none,
 * where it made no change in Mate, and its own sheet stands.
 */
export const taskSheetChange = (
  row: Pick<BoardRow, "change" | "lane" | "status">,
): { readonly repo: string; readonly number: number } | undefined =>
  row.lane === "stopped" || row.lane === "done" || row.status === "failed"
    ? undefined
    : row.change?.work;

/**
 * A task's work, as the Board links it: its change in Mate, else the latest change a person's Mate
 * linked to the task it took, else its pull request on GitHub where it has nothing else. A pull
 * request HQ names beside a change is that change's on GitHub (`pullRequestLink`), never its work.
 */
function changeLink(task: HqAppTask, context: BoardContext): BoardRow["change"] {
  const change = task.change ?? task.changes?.at(-1) ?? null;
  if (change === null) {
    if (task.pullRequest === null) return null;
    const label = pullRequestName(task.pullRequest);
    return { label, said: label, href: task.pullRequest.url, external: true };
  }
  const key = lineChangeKey({ repository: change.repo, number: change.number });
  return {
    label: context.changeLabels?.get(key) ?? changeNumberLabel(change.number, undefined),
    said: `#${String(change.number)}`,
    href: changeRoutePath(context.appId ?? "", change.repo, change.number),
    external: false,
    work: { repo: change.repo, number: change.number },
  };
}

/**
 * Whether HQ holds a Mate on its last task's open change: only a Mate older than HQ's change per
 * task (`TASK_CHANGES_SINCE`) is, its one working copy holding that work; a newer one, or one
 * whose version nothing says, takes tasks meanwhile.
 */
export function heldOnItsChange(version: string | undefined): boolean {
  return version !== undefined && compareSemverVersions(version, TASK_CHANGES_SINCE) < 0;
}

/**
 * Where a live task stands, with what HQ's navigation says of it (a stop taken, a question), and a
 * merged one with where its change stands in production; merged while HQ has not answered that.
 */
function liveStatus(
  task: HqAppTask,
  live: HqNavigationMateTask | undefined,
  released: ((task: HqAppTask) => ReleaseStanding | undefined) | undefined,
): TaskStatus {
  if (live?.stopping === true || task.state === "stopping") return "stopping";
  if (live?.waiting === true) return "waiting";
  const status = recordStatus(task);
  return releasedStatus(status, released?.(task) ?? "merged") ?? status;
}

/** What the Board reads besides HQ's tasks: the names it says and what HQ's navigation says now. */
export interface BoardContext {
  readonly appId?: string;
  /** What navigation says of the tasks the pool is on now, by id. */
  readonly live?: ReadonlyMap<string, HqNavigationMateTask>;
  readonly openChanges?: ReadonlyArray<OpenTaskChange> | undefined;
  /** Numbered labels from HQ's standing, keyed by repository and number. */
  readonly changeLabels?: ReadonlyMap<string, string>;
  /**
   * Where a merged task's change stands in production (`useReleaseStanding`); `undefined`, or
   * none given: merged, claiming nothing about production.
   */
  readonly released?: (task: HqAppTask) => ReleaseStanding | undefined;
  /** Whether every change of a merged task runs on the stage (`useStageStanding`). */
  readonly onStage?: (task: HqAppTask) => boolean;
  /** Whether HQ holds a Mate, by its project, on its open change (`heldOnItsChange`). */
  readonly held?: (projectId: string) => boolean;
  /** The reader's Zerops user id: a task they put or took says "you". */
  /**
   * An automated Mate takes the Board's queued tasks in their order: a queued row says its place
   * in line. `false`: none does, there is no line, and a queued task waits for someone to take it.
   */
  readonly inLine?: boolean;
  readonly viewerId?: string | undefined;
  readonly answers?: ReadonlyArray<BoardWait> | undefined;
  readonly waitingTasks?: ReadonlySet<string> | undefined;
  /** HQ's Work asks of the reader, by Work key (`workAsksOf`): a task's is its `t:<task>` key's. */
  readonly asks?: ReadonlyMap<string, { readonly kind: keyof typeof WORK_ASK_PRESSES }> | undefined;
  /** What every surface calls a person, by their Zerops user id. */
  readonly personName?: (userId: string) => string | undefined;
  /** A Mate the reader's list holds, by its project: its name; `undefined` where it holds none. */
  readonly mateName?: (projectId: string) => string | undefined;
  readonly working?: (projectId: string) => boolean;
  /**
   * The conversation a task the reader took was taken into, by the task (`takenConversationsAtom`):
   * the Mate's rows this page holds say it; `undefined` where none does.
   */
  readonly takenConversation?: (taskId: string) => TakenConversationAt | undefined;
  /** Whether a Mate opens for the reader, as HQ says it (`shownMateVisibilityAtom`); none: it does not. */
  readonly mateOpens?: (projectId: string) => boolean;
}

/** A conversation in Mate, in the environment of the Mate it is in. */
export interface TakenConversationAt {
  readonly environmentId: string;
  readonly conversationId: string;
}

const nobody = () => undefined;

/** "you", their name, or "someone" where the member list does not name them. */
function personWords(userId: string, context: BoardContext): string {
  if (userId === context.viewerId) return "you";
  return (context.personName ?? nobody)(userId) ?? "someone";
}

/**
 * Where a task came from, in the reader's words: an issue, a channel, a schedule as its source
 * names it, linked out where it has an address; a person's Put on board by who put it, linked back
 * to the chat it came from (whose, said in full) only where the reader's list holds that Mate, and
 * a New task put on the Board itself by who put it, with no way back: it came from nowhere else.
 */
export function originOf(task: HqAppTask, context: BoardContext): BoardOrigin {
  const source = task.source;
  if (source?.kind !== "conversation" && source?.kind !== "board")
    return {
      kind: source?.kind ?? null,
      words: task.label,
      putBy: null,
      putter: null,
      chat: null,
      full: task.label,
      url: task.url,
      conversation: null,
    };
  return putOrigin(source, context);
}

/** A person's Put on board, as every surface says where the task came from (`originOf`). */
export function putOrigin(
  source: ConversationSource | BoardSource,
  context: BoardContext,
): BoardOrigin {
  const putBy = personWords(source.putBy, context);
  const words = `Put on board by ${putBy}`;
  const putter = source.putBy;
  if (source.kind === "board")
    return {
      kind: source.kind,
      words,
      putBy,
      putter,
      chat: null,
      full: words,
      url: null,
      conversation: null,
    };
  const mate = (context.mateName ?? nobody)(source.mateProjectId);
  return {
    kind: source.kind,
    words,
    putBy,
    putter,
    chat: mate ?? null,
    full: mate === undefined ? words : `${words} in ${mate}’s chat`,
    url: null,
    conversation:
      mate === undefined
        ? null
        : { mateProjectId: source.mateProjectId, conversationId: source.conversationId },
  };
}

/** Who has a task: the person who took it, else the pool's Mate HQ handed it to. */
function holderOf(task: HqAppTask, context: BoardContext): BoardHolder | null {
  const taker = task.taker;
  if (taker?.kind === "person")
    return {
      kind: "person",
      userId: taker.userId,
      name: personWords(taker.userId, context),
      called: (context.personName ?? nobody)(taker.userId) ?? null,
      projectId: taker.mateProjectId,
      mate: (context.mateName ?? nobody)(taker.mateProjectId) ?? null,
    };
  if (taker?.kind === "pool")
    return {
      kind: "pool",
      projectId: taker.mateProjectId,
      name: task.mate?.projectId === taker.mateProjectId ? task.mate.name : null,
    };
  return task.mate === null
    ? null
    : { kind: "pool", projectId: task.mate.projectId, name: task.mate.name };
}

/** "Sol · 12m": whose, and how long or when; either alone where the other is not known. */
const whoWords = (name: string | null, time: string): string =>
  [name, time === "—" ? null : time].filter((part) => part !== null).join(" · ");

/** "Taken by you", "Taken by Ana": a taken task's state, beside its Mate and how long it is held. */
const takenWords = (holder: BoardHolder | null): string =>
  holder?.kind === "person" ? `Taken by ${holder.name}` : taskStatusWords("taken");

/**
 * A row's state in words, where its lane does not already say it: a pool task's start or stop, who
 * took it, or Up next while its Mate has not started it (`nextOnItsMate`), as its panel's head says;
 * whom a person's put asks; how an ended task ended. A working pool task says nothing (its face
 * does), nor a queued, waiting or up-for-review one beyond its lane.
 */
function stateOf(
  status: TaskStatus,
  holder: BoardHolder | null,
  task: HqAppTask,
  word: string,
): string | null {
  switch (status) {
    case "taken":
      return nextOnItsMate(task) ? WORK_CARD_WORDS.upNext : takenWords(holder);
    case "starting":
    case "stopping":
    case "waiting":
      return word;
    case "review":
      return holder?.kind === "person" ? takenWords(holder) : null;
    case "merged":
    case "unreleased":
    case "live":
    case "final":
    case "closed":
    case "done":
    case "failed":
    case "stopped":
      return word;
    case "held":
    case "queued":
    case "working":
      return null;
  }
}

/**
 * The Board's rows from HQ's tasks of the application, as of `nowMs`, each in its lane: a live
 * pool task's cost, time and state from HQ's navigation (`context.live`), so they move as each
 * report lands without the Board read again; a taken task's time since it was taken.
 */
export function boardOf(
  tasks: ReadonlyArray<HqAppTask>,
  nowMs: number,
  context: BoardContext,
): Board {
  const lanes: Record<Lane, Array<BoardRow>> = {
    queued: [],
    progress: [],
    review: [],
    merged: [],
    live: [],
    done: [],
    stopped: [],
  };
  const blocked: Array<BlockedMate> = [];
  const live = context.live ?? new Map<string, HqNavigationMateTask>();
  const held = context.held ?? (() => false);
  const byId = new Map(tasks.map((task) => [task.id, task] as const));
  const waiters = waitersOf(tasks, byId);
  const answers = new Map(context.answers?.map((wait) => [wait.taskId, wait]));
  const inHand = new Map<string, string | null>();
  const inHandOf = (projectId: string) => {
    if (!inHand.has(projectId)) inHand.set(projectId, taskInHand(tasks, projectId));
    return inHand.get(projectId);
  };
  for (const task of tasks) {
    const now = live.get(task.id);
    const status = liveStatus(task, now, context.released);
    const linkedStanding =
      status === "review" || status === "failed"
        ? (linkedTaskStanding(task.change ?? task.changes?.at(-1), context.openChanges) ??
          (task.work?.state === "checked" || task.work?.state === "making"
            ? task.work.state
            : undefined))
        : undefined;
    const needs = needsOf(task, byId);
    const broken = status === "held" ? needs.filter((need) => need.state === "broken") : [];
    // A held task whose need broke waits on a person: drop that need, or stop the task.
    const holder = holderOf(task, context);
    const change = changeLink(task, context);
    const briefQueued = nextOnItsMate(task);
    const atWork =
      holder?.kind === "pool"
        ? status === "working"
        : holder?.kind === "person" &&
          context.working?.(holder.projectId) === true &&
          inHandOf(holder.projectId) === task.id;
    const answered = answeredByItsMate({
      status,
      change: task.change ?? task.changes?.at(-1) ?? null,
      briefQueued,
      workingOnIt: atWork,
      crew: task.progress?.state,
    });
    const step = taskWorkStep(
      status,
      status === "failed" ? (linkedStanding ?? task.work) : (task.work ?? linkedStanding),
      (holder?.kind === "person" ? holder.mate : holder?.name) ?? undefined,
    );
    const waits = context.waitingTasks?.has(task.id) ?? step.waits;
    const need = context.asks?.get(taskWorkKey(task.id))?.kind;
    const work = workSection(step);
    const lane = workLane(status, work);
    const changeKeys = (
      task.change === null ? (task.changes ?? []) : [task.change, ...(task.changes ?? [])]
    ).map(({ repo, number }) => lineChangeKey({ repository: repo, number }));
    const workedMs = now?.workedMs ?? task.workedMs;
    const time =
      lane === "queued"
        ? shortAge(task.createdAt, nowMs)
        : isEndedLane(lane)
          ? (endedWords(task.endedAt, nowMs) ?? "—")
          : // How long its holder has had it, on the history's clock: since a person took it, or
            // since HQ handed it to a pool Mate.
            shortAge((holder?.kind === "person" ? task.takenAt : task.startedAt) ?? null, nowMs);
    const age = isEndedLane(lane) ? shortAge(task.endedAt, nowMs) : time;
    const holderName = holder?.kind === "person" ? holder.mate : (holder?.name ?? null);
    const carried = context.takenConversation?.(task.id);
    // Done with its change open: a Mate HQ holds waits for it while navigation still names it.
    if (status === "review" && holder?.kind === "pool" && change !== null) {
      if (held(holder.projectId) && now !== undefined)
        blocked.push({ projectId: holder.projectId, change });
    }
    lanes[lane].push({
      id: task.id,
      lane,
      work,
      status,
      ...(linkedStanding === undefined ? {} : { linkedStanding }),
      title: task.title,
      origin: originOf(task, context),
      holder,
      position:
        lane === "queued" && status === "queued"
          ? (task.position ?? (context.inLine === false ? null : lanes.queued.length + 1))
          : null,
      // Its putter drops the need or stops it (an owner or admin may too).
      state:
        broken.length > 0
          ? task.source?.kind === "conversation"
            ? `Waits on ${personWords(task.source.putBy, context)}`
            : "Waits on a person"
          : answered
            ? TASK_REPLIED
            : stateOf(
                status,
                holder,
                task,
                step.word.replace(/^./u, (first) => first.toUpperCase()),
              ),
      asks: waits ? "you" : null,
      who: whoWords(holderName, time),
      time: time === "—" ? "" : time,
      age: age === "—" ? "" : age,
      endedAt: task.endedAt ?? undefined,
      // A pool Mate's own count of the minutes it worked, which its panel says as such.
      worked: holder?.kind === "pool" && workedMs != null ? workedWords(workedMs) : null,
      // Nothing spent while queued; a person's own Mate spends their subscription, never the
      // organization's budget.
      cost:
        lane === "queued" || holder?.kind === "person"
          ? ""
          : costWords(now?.spentUsd ?? task.spentUsd),
      route: taskConversationRoute(task, carried),
      ...(carried === undefined ? {} : { conversationId: carried.conversationId }),
      briefQueued,
      atWork,
      answered,
      change,
      pullRequest: pullRequestLink(task.pullRequest),
      ...(changeKeys.length === 0 ? {} : { changeKeys }),
      ...(status === "unreleased" && context.onStage?.(task) === true ? { onStage: true } : {}),
      why:
        status === "failed" || status === "stopped" || status === "closed" || status === "done"
          ? task.detail
          : null,
      // A task whose need broke asks nothing: it waits on its putter to drop the need or stop it.
      question: status === "waiting" ? task.detail : null,
      answer: answers.get(task.id),
      ...(need === undefined ? {} : { need }),
      needs,
      broken,
      waiters: waiters.get(task.id) ?? [],
      brief: task.brief ?? null,
      result: task.result ?? null,
      history: historyOf(task, status, holder, holderName, nowMs, context),
      crew:
        holder?.kind === "person" && task.progress != null
          ? {
              state: task.progress.state,
              done: task.progress.done,
              total: task.progress.total,
              projectId: holder.projectId,
              opens: context.mateOpens?.(holder.projectId) === true,
            }
          : null,
    });
  }
  // A held task stands after every task the queue hands out, in the order HQ answered them.
  const placeOf = (row: BoardRow) => row.position ?? Number.MAX_SAFE_INTEGER;
  lanes.queued.sort((a, b) => placeOf(a) - placeOf(b));
  return {
    lanes,
    blocked,
    shown: {
      merged: countRecent(lanes.merged, nowMs),
      live: countRecent(lanes.live, nowMs),
      done: RECENT_SHOWN,
      stopped: RECENT_SHOWN,
    },
  };
}

/** A change on the Board: HQ's standing of it, and the task it became where the Board holds it. */
export interface BoardChangeItem {
  readonly kind: "change";
  readonly key: string;
  readonly change: BoardChangeRow;
  readonly task: BoardRow | null;
  /** The Work section it stands in: where its line is lit (`workLine`). */
  readonly work: WorkState;
  readonly age?: string;
  readonly stage?: ChangeStatus | undefined;
  /** Its lane's heading says what it waits for (`laneHold`): its row does not say it again. */
  readonly heldByLane?: true;
}

/** A row waits on someone: a change whose ask is the reader's, or a task that asks or is held. */
const waitsOnSomeone = (item: BoardItem): boolean =>
  item.kind === "change"
    ? item.change.button !== undefined && item.change.need !== undefined
    : item.row.question !== null || item.row.broken.length > 0;

/**
 * The hold a lane's heading says once (`SharedHold`): where two or more of its rows wait and every
 * one of them is a change held by the same hold, freed by one press. Waits that differ, or a row
 * that waits alone, say their own words on their rows.
 */
export function laneHold(items: ReadonlyArray<BoardItem>): SharedHold | undefined {
  const holds = items
    .filter(waitsOnSomeone)
    .map((item) =>
      item.kind === "change" && item.change.need !== undefined
        ? sharedHold(item.change.need, item.change.pull.repository)
        : undefined,
    );
  const [first] = holds;
  if (holds.length < 2 || first === undefined) return undefined;
  return holds.every((hold) => hold !== undefined && sameHold(hold, first)) ? first : undefined;
}

export type BoardStages = ReadonlyMap<string, ChangeStatus>;

/** Stage standing by change, shared by task-backed and standalone rows. */
export function boardStagesOf(
  changes: ReadonlyArray<HqChange> | undefined,
  placement: ChangePlacement,
): BoardStages {
  const stages = new Map<string, ChangeStatus>();
  for (const change of changes ?? []) {
    const status = stageWorkStatus(change, placement);
    if (status === undefined) continue;
    const key = lineChangeKey({ repository: change.repo, number: change.number });
    stages.set(key, status);
  }
  return stages;
}

/** One row of a lane: a task, or a change with the task it became. */
export type BoardItem =
  | { readonly kind: "task"; readonly key: string; readonly row: BoardRow }
  | BoardChangeItem;

const taskItem = (row: BoardRow): BoardItem => ({ kind: "task", key: row.id, row });

/**
 * The Board as its page draws it: its lanes, each with its rows, a change and the task it became
 * one row, the task leaving the lane it stood in. Drafts lead In progress and accepted changes lead
 * In review; what waits on the reader stands in its stop's lane like any other. An ended lane
 * shows its latest few (`Board.shown`), the rest (`rest`) once the reader opens it (`opened`);
 * Merged and Live show the ones that merged this week, never fewer than their latest few, and
 * count the week's while they hold earlier ones too.
 *
 * Until the Board stands read (`boardRead`) no lane holds a row or a count: each stands with its
 * heading and placeholders, so nothing is drawn that the read Board would take back. While the
 * tasks read, the placeholders are the rows navigation says will land, and the merged lane is
 * unnamed: whether its tasks stand under Merged or Live is HQ's positions answer. Once the tasks
 * are in, each lane holds a placeholder for each row it would show from what is in hand, an ended
 * lane no more than its latest few.
 *
 * With a version picked (`version`), Live holds what that release carried, whole: its changes and
 * the tasks they came from. A release HQ kept no record of says that instead of rows, and one
 * whose changes the Board no longer lists says so.
 */
export function boardLanes(
  read: BoardView["read"],
  sections: BoardChangeOverview | "reading" | undefined,
  opened: ReadonlySet<Lane>,
  nowMs = Date.now(),
  stages?: BoardStages,
  version?: PickedVersion | "reading",
) {
  const known = boardRead(read, sections, version);
  const lanes = read.state === "known" ? read.board.lanes : undefined;
  const tasks = lanes === undefined ? [] : Object.values(lanes).flat();
  const held = sections === "reading" ? undefined : sections;
  const changes = [
    ...(held?.inProgress ?? []).map((row) => ({ row, lane: "progress" as const })),
    ...(held?.inReview ?? []).map((row) => ({ row, lane: "review" as const })),
    ...(held?.merged ?? []).map((row) => ({
      row,
      lane: "merged" as const,
      release: row.release,
    })),
  ].map((entry) => ({ ...entry, ...entry.row.pull }));
  const joined = works({
    tasks,
    changes,
    joins: (task, change) =>
      task.lane !== "stopped" &&
      (task.status !== "failed" ||
        (task.lane === change.lane &&
          task.change?.work?.repo === change.repository &&
          task.change.work.number === change.number)),
  });
  const taskItems = joined.flatMap((work) => (work.kind === "task" ? [work.task] : []));
  const inLane = (lane: Lane) =>
    joined.flatMap((work): BoardChangeItem[] =>
      work.kind === "change" && work.change.lane === lane
        ? [
            {
              kind: "change",
              key: lineChangeKey(work.change),
              change: work.change.row,
              task: work.task,
              work: work.change.row.state,
            },
          ]
        : [],
    );
  const progress = inLane("progress");
  const review = inLane("review");
  const merged = joined.flatMap((work) => {
    if (work.kind !== "change" || work.change.lane !== "merged") return [];
    const { row: change, release } = work.change;
    const key = lineChangeKey(change.pull);
    const status = releasedStatus("merged", release) ?? "merged";
    return [
      {
        lane: laneOf(status),
        at: change.pull.mergedAt ?? "",
        item: {
          kind: "change",
          key,
          change,
          task: work.task,
          work: status === "live" ? "live" : "merged",
          age: shortAge(change.pull.mergedAt ?? null, nowMs),
          stage: status === "live" ? undefined : stages?.get(key),
        } satisfies BoardChangeItem,
      },
    ];
  });
  const listed = LANES.flatMap((lane) => {
    const tasks = taskItems.filter((row) => row.lane === lane.id);
    const landed = merged.filter((change) => change.lane === lane.id);
    const tasksInLane =
      landed.length === 0
        ? tasks.map(taskItem)
        : [...tasks.map((task) => ({ at: task.endedAt ?? "", item: taskItem(task) })), ...landed]
            .sort((left, right) => right.at.localeCompare(left.at))
            .map(({ item }) => item);
    const changes = lane.id === "progress" ? progress : lane.id === "review" ? review : [];
    const picked = lane.id === "live" && version !== "reading" ? version : undefined;
    const items = [...changes, ...tasksInLane].filter(
      (item) => picked === undefined || carriedBy(picked, item),
    );
    if (!known) {
      const placeholders =
        read.state === "reading"
          ? read.predicted[lane.id]
          : isEndedLane(lane.id)
            ? Math.min(items.length, RECENT_SHOWN)
            : items.length;
      if (placeholders === 0) return [];
      return [
        {
          ...lane,
          named: !(read.state === "reading" && lane.id === "merged"),
          count: undefined,
          items: [],
          rest: [],
          open: false,
          earlier: 0,
          placeholders,
          more: false,
          pendingMore: read.state === "reading" && predictedMore(read.predicted, lane.id),
        },
      ];
    }
    const hold = laneHold(items);
    const rows =
      hold === undefined
        ? items
        : items.map((item) =>
            item.kind === "change" && waitsOnSomeone(item)
              ? { ...item, heldByLane: true as const }
              : item,
          );
    if (items.length === 0 && picked === undefined) return [];
    const weekly = picked === undefined && (lane.id === "merged" || lane.id === "live");
    // Merged and Live hold what merged this week, and never fewer than their latest few: a lane
    // that merged nothing this week still shows its last merges, never a heading over a Show more.
    const week =
      read.state !== "known" || !isEndedLane(lane.id)
        ? null
        : weekly
          ? countRecent([...tasks, ...landed.map(({ at }) => ({ endedAt: at }))], nowMs)
          : RECENT_SHOWN;
    const fold =
      week === null || picked !== undefined ? null : weekly ? Math.max(week, RECENT_SHOWN) : week;
    const more = fold !== null && items.length > fold;
    // HQ's read holds only the tasks that ended last, so Done's heading never counts its rows once
    // it folds: it says how many ended this week, or nothing.
    const endedThisWeek =
      (lane.id === "done" || lane.id === "stopped") && more ? countRecent(tasks, nowMs) : null;
    return [
      {
        ...lane,
        named: true,
        // Merged and Live say how many merged this week while they hold earlier ones too.
        count:
          weekly && more && week !== null && week > 0
            ? `${String(week)} this week`
            : endedThisWeek !== null
              ? endedThisWeek > 0
                ? `${String(endedThisWeek)} this week`
                : undefined
              : items.length === 0
                ? undefined
                : String(items.length),
        items: more ? rows.slice(0, fold) : rows,
        // Past its latest few, the rest, opened in place while the reader asked for them (`open`).
        rest: more ? rows.slice(fold) : [],
        open: opened.has(lane.id),
        earlier: more && fold !== null ? items.length - fold : 0,
        placeholders: 0,
        more,
        pendingMore: false,
        ...(hold === undefined ? {} : { hold }),
        ...(picked === undefined
          ? {}
          : picked.carried === undefined
            ? { note: WORK_GROUP_WORDS.unknownLive(picked.tag) }
            : items.length === 0
              ? { note: WORK_EMPTY_WORDS.offBoard(picked.tag) }
              : {}),
      },
    ];
  });
  // Some row counts its crew's pieces: every line keeps a count's room, so the words after the
  // count stand on one edge on every row of the Board.
  const crews = listed.some((lane) =>
    [...lane.items, ...lane.rest].some(
      (item) =>
        item.kind === "task" &&
        item.row.crew !== null &&
        crewPiecesCounted(item.row.crew.done, item.row.crew.total) !== null,
    ),
  );
  return { lanes: listed, crews, known };
}

/**
 * Whether the Board stands read: its tasks' read has answered (or failed, or is not the reader's),
 * and so have the application's changes with their Work and HQ's word on its releases, each
 * `"reading"` until it has. What a lane holds is decided only once all have answered.
 */
export function boardRead<Versions>(
  read: BoardView["read"],
  sections: BoardChangeOverview | "reading" | undefined,
  versions: Versions | "reading" | undefined,
): boolean {
  return read.state !== "reading" && sections !== "reading" && versions !== "reading";
}

/** Whether navigation says an ended lane will hold more than its latest few. */
function predictedMore(predicted: Predicted, lane: Lane): boolean {
  return (
    (lane === "merged"
      ? predicted.mergedMore
      : lane === "live"
        ? predicted.liveMore
        : lane === "done"
          ? predicted.doneMore
          : lane === "stopped"
            ? predicted.stoppedMore
            : undefined) === true
  );
}

/** The version the reader picked over Live, and the changes it carried (`liveVersions`). */
export interface PickedVersion {
  readonly tag: string;
  /** `lineChangeKey`s; `undefined` where HQ kept no record of what it carried. */
  readonly carried: ReadonlySet<string> | undefined;
}

/** The version picked over Live, its changes keyed as the Board's rows are. */
export function pickedVersion(version: Pick<LiveVersion, "tag" | "carried">): PickedVersion {
  return {
    tag: version.tag,
    carried:
      version.carried === undefined
        ? undefined
        : new Set(
            version.carried.map(({ repo, number }) => lineChangeKey({ repository: repo, number })),
          ),
  };
}

/** Whether `item` went live with the picked version: its change did, or one of its task's. */
function carriedBy(version: PickedVersion, item: BoardItem): boolean {
  const { carried } = version;
  if (carried === undefined) return false;
  return item.kind === "change"
    ? carried.has(item.key)
    : (item.row.changeKeys ?? []).some((key) => carried.has(key));
}

/** A task's own mark, where no face carries its state. */
export type TaskGlyph =
  | "queued"
  | "held"
  | "merged"
  | "live"
  | "done"
  | "failed"
  | "stopped"
  | "closed"
  | "release";

/**
 * What leads a row: who holds the work now. The Mate that has it, wearing the task's state — at
 * work, asking, or at rest — a pool Mate or the Mate a person took it into (the work is the
 * Mate's); the person whose move a change waits on (`changeHolder`); a seat that waits for a role
 * (any merger, an Owner or Admin), named on hover; or, while nobody holds it — queued, waiting for
 * other tasks, merged, live or ended — its own mark for how it stands (`TaskGlyph`).
 */
export type RowLead =
  | {
      readonly kind: "mate";
      readonly projectId: string;
      readonly state: "working" | "needs" | "idle";
    }
  | { readonly kind: "person"; readonly userId: string; readonly name: string }
  | { readonly kind: "seat"; readonly words: string }
  | { readonly kind: "glyph"; readonly glyph: TaskGlyph };

/**
 * The lead of a task's row (`RowLead`): its Mate while one has it, in the Backlog as under way;
 * else its mark — under Merged and Live theirs, under Done how it ended, queued or waiting for
 * others.
 */
export function rowLead(
  row: Pick<BoardRow, "lane" | "status" | "holder" | "atWork" | "asks">,
): RowLead {
  const { holder } = row;
  if (row.status === "failed") return { kind: "glyph", glyph: "failed" };
  if (row.lane === "stopped") return { kind: "glyph", glyph: "stopped" };
  if (row.lane === "merged" || row.lane === "live") return { kind: "glyph", glyph: row.lane };
  if (row.lane === "done") return { kind: "glyph", glyph: "done" };
  // A queued task's Mate is the one that dropped it, never one that holds it.
  if (holder === null || row.status === "queued" || row.status === "held")
    return { kind: "glyph", glyph: row.status === "held" ? "held" : "queued" };
  return {
    kind: "mate",
    projectId: holder.projectId,
    state: row.asks !== null ? "needs" : row.atWork ? "working" : "idle",
  };
}

/**
 * The lead of a change's row (`RowLead`): its Mate, in the needs mood where its move is the
 * reader's, as a task's row leads; the person HQ names next where it is someone else's; a seat
 * waiting for a role; and where nobody holds it, its mark for where it stands — merged, live,
 * ended — or its Mate while it is still open.
 */
export function changeLead(item: Pick<BoardChangeItem, "change" | "work">): RowLead {
  const { holder, pull } = item.change;
  const mate: RowLead = { kind: "mate", projectId: pull.mateProjectId, state: "idle" };
  switch (holder.kind) {
    case "mate":
      return mate;
    case "person":
      return holder.name === "you"
        ? { ...mate, state: "needs" }
        : { kind: "person", userId: holder.userId, name: holder.name };
    case "nobody":
      if (holder.words !== undefined) return { kind: "seat", words: holder.words };
      switch (item.work) {
        case "merged":
        case "live":
          return { kind: "glyph", glyph: item.work };
        case "ended":
          return { kind: "glyph", glyph: "closed" };
        case "notStarted":
          return { kind: "glyph", glyph: "queued" };
        case "making":
        case "checked":
          return mate;
      }
  }
}

/** What each lane's word means, as the surfaces that head a task draw it beside its dot. */
const LANE_TONE: Readonly<Record<Exclude<Lane, "done" | "stopped">, TaskTone>> = {
  progress: "working",
  review: "review",
  queued: "quiet",
  merged: "finished",
  live: "finished",
};

/**
 * Where a task stands, as every surface that heads it says it — its panel on the Board, its card
 * and bar in its conversation: the name of the lane the Board stands it in, in that lane's tone,
 * so a task under Ready to merge says Ready to merge wherever it is drawn, whoever has it (who does
 * is a fact of its own), and one whose change merged says where it stands: Live where a production
 * runs it, else Merged. Done and Stopped show the task's outcome. A stop under way says Stopping. A
 * task taken while its Mate was on another, its brief still queued behind that turn
 * (`briefQueued`), says Up next, quietly: the Board stands it In progress, but its Mate has not
 * started it. A task that waits on the reader says so in the attention's tone, whichever lane it
 * stands in.
 */
export function laneState(
  lane: Lane,
  status: TaskStatus,
  briefQueued: boolean,
  standing?: WorkState,
): { readonly words: string; readonly tone: TaskTone } {
  if (status === "failed") return { words: FAILED_WORD, tone: "failed" };
  if (lane === "done" || lane === "stopped" || status === "stopping" || status === "review")
    return { words: taskStatusWords(status, standing), tone: taskStatusTone(status) };
  if (taskWorkStep(status, standing).waits) return { words: WORK_GROUP_WORDS.waits, tone: "needs" };
  if (lane === "progress" && briefQueued) return { words: WORK_CARD_WORDS.upNext, tone: "quiet" };
  return { words: LANE_NAME[lane], tone: LANE_TONE[lane] };
}

/**
 * The lead of a task named beside another (a need, a task waiting on it): its row's where the
 * Board holds it, else its mark from where that need stands — met is done, waiting is queued, and
 * broken says how it ended.
 */
export function refLead(
  need: { readonly state?: BoardNeed["state"]; readonly ended?: string | null },
  row: BoardRow | undefined,
): RowLead {
  if (row !== undefined) return rowLead(row);
  if (need.state === "met") return { kind: "glyph", glyph: "done" };
  if (need.state === "broken")
    return {
      kind: "glyph",
      glyph: need.ended === "failed" ? "failed" : "stopped",
    };
  return { kind: "glyph", glyph: "queued" };
}

/**
 * One part of a change's line, said one after another with " · " between them; a part that carries
 * a state that needs the reader wears its ink.
 */
export interface LinePart {
  readonly text: string;
  readonly tone?: "attention" | "failed" | undefined;
}

/** Show a linked Work's Stage result, with failure ahead of progress or arrival. */
export function taskStageWords(
  row: Pick<BoardRow, "changeKeys" | "onStage">,
  stages: BoardStages | undefined,
): { readonly words: string; readonly failed: boolean } | null {
  const linked = row.changeKeys?.map((key) => stages?.get(key)) ?? [];
  const failed = linked.find((status) => status?.kind === "failed");
  if (failed !== undefined) return { words: failed.word, failed: true };
  const underway = linked.find(
    (status) => status?.kind === "building" || status?.kind === "waiting",
  );
  if (underway !== undefined) return { words: underway.word, failed: false };
  if (
    row.onStage === true ||
    (linked.length > 0 && linked.every((status) => status?.kind === "arrived"))
  )
    return {
      words: linked[0]?.word ?? workCellText("M3", { mate: "Its Mate" }).word,
      failed: false,
    };
  return null;
}

/** Where a row's work stands, in its ink: quiet, or a failure's. Never the act it needs. */
export interface RowWord {
  readonly text: string;
  readonly tone: "failed" | "quiet";
}

/** Whom a row waits on: the reader, or another person, by their face and the words that name them. */
export type RowWaits =
  | { readonly kind: "you" }
  | ({ readonly kind: "person"; readonly said: string } & WaitsOn);

/** The phase mark, number and state of a Board row, and at its end whom it waits on. */
export interface RowLook {
  readonly phase: WorkStop | null;
  readonly waits: RowWaits | null;
  readonly ink: "own" | "attention" | "failed";
  readonly number: string | null;
  readonly word: RowWord | null;
  readonly reason: string | null;
  readonly said: string;
  /** A task's crew's count of pieces, where its Mate told HQ one (`TaskLife.crew`); a change has none. */
  readonly crew: TaskLife["crew"];
  /** It waits on the reader: a crew count it draws stands out with it. */
  readonly yours: boolean;
}

const capitalized = (said: string): string => said.charAt(0).toUpperCase() + said.slice(1);

/** A change's standing in its Work's shortest words (`workPhase`), capitalized; `null` where it says none. */
function standingWord(status: Pick<ChangeStatus, "word" | "summary">): string | null {
  const phase = workPhase(status);
  return phase === "" ? null : capitalized(phase);
}

/** Parts said one after another on a line's hover, each once, the empty ones left out. */
const saidOnce = (parts: ReadonlyArray<string | null | undefined>): string =>
  parts
    .filter((part): part is string => part != null && part !== "")
    .filter((part, at, all) => all.indexOf(part) === at)
    .join(" · ");

/**
 * A row's look (`RowLook`): a task's from its life (`taskLife`), a change's — a Draft with no task,
 * or the task it carries — from where the change stands. Its end is never the act it needs: whom
 * it waits on as a mark (the reader, else the person whose move it is where its lead is not
 * already that person), then where its work stands in one quiet word — a change under way by its
 * Work's word, where its lane's heading does not say its hold; a merged one by where Stage stands
 * with it; a task by its card's word where it has one (`TaskLife.standing`). A change led by the
 * person it waits on says where it stands as they read it (`heldMoveStanding`). A failure says
 * itself in its ink wherever it stands; a press of the reader's under way, its word.
 */
export function rowLook(input: {
  readonly item:
    | {
        readonly kind: "task";
        readonly life: TaskLife;
        readonly press: RowPress;
        readonly change?: BoardRow["change"] | undefined;
      }
    | Pick<BoardChangeItem, "kind" | "change" | "task" | "work" | "stage" | "heldByLane">;
  /** Merged, its changes' Stage build in a line's words (`taskStageWords`); none: not said. */
  readonly stage?: { readonly words: string; readonly failed: boolean } | null | undefined;
  readonly age: string;
}): RowLook {
  const { item } = input;
  if (item.kind === "change") {
    const { change } = item;
    const { holder } = change;
    const status = item.stage ?? change.status;
    const phase = WORK_PHASE[item.work];
    const failedTask = item.task?.status === "failed" ? item.task : null;
    const failed = failedTask !== null || change.tone === "failed";
    const landed = item.work === "merged" || item.work === "live" || item.work === "ended";
    const ongoing = status.kind === "building" || status.kind === "waiting";
    // A lead that already is the person it waits on says them once: its end draws no face, and
    // says where the work stands as that person reads it, never words that name them again.
    const lead = changeLead(item);
    const ledByHolder =
      holder.kind === "person" && lead.kind === "person" && lead.userId === holder.userId;
    // Where it stands: a landed change only by where Stage stands with it, or its failure.
    const standing =
      failedTask !== null
        ? FAILED_WORD
        : item.heldByLane === true || (landed && item.stage === undefined && !failed)
          ? null
          : failed
            ? capitalized(workWordWithoutTurn(status.word))
            : ((ledByHolder ? heldMoveStanding(change.pull.next?.move) : undefined) ??
              standingWord(status));
    return {
      phase,
      waits:
        holder.kind !== "person" || ledByHolder
          ? null
          : holder.name === "you"
            ? { kind: "you" }
            : {
                kind: "person",
                userId: holder.userId,
                name: holder.name,
                said: change.waitsOnAuthor ?? WORK_CARD_WORDS.waitsOn(holder.name),
              },
      ink: failed ? "failed" : change.tone === "your-turn" ? "attention" : "own",
      number: showsWorkNumber(phase) ? change.numberLabel : null,
      reason: failedTask?.why ?? null,
      word:
        standing === null
          ? null
          : { text: standing, tone: failed || status.kind === "failed" ? "failed" : "quiet" },
      crew: null,
      yours: change.button !== undefined,
      said: saidOnce([
        phase === null ? null : WORK_PHASE_WORDS[phase],
        change.who,
        showsWorkNumber(phase) ? change.numberLabel : null,
        failedTask === null ? status.word : FAILED_WORD,
        failedTask?.why,
        ongoing ? null : (change.waitsOnAuthor ?? change.next),
        input.age,
      ]),
    };
  }
  const { life, press } = item;
  const number =
    showsWorkNumber(life.phase) && item.change?.work !== undefined ? item.change.said : null;
  const pressWord: RowWord | null =
    press.kind === "refused"
      ? { text: press.words, tone: "failed" }
      : press.kind === "working"
        ? { text: press.words ?? "…", tone: "quiet" }
        : null;
  // Whom it waits on is a mark at the row's end, never words; where it stands follows it.
  const word: RowWord | null =
    pressWord ??
    (input.stage?.failed === true
      ? { text: input.stage.words, tone: "failed" }
      : life.tone === "danger"
        ? { text: life.words, tone: "failed" }
        : input.stage != null
          ? { text: input.stage.words, tone: "quiet" }
          : life.outcome?.glyph === "stopped"
            ? { text: life.words, tone: "quiet" }
            : life.standing === null
              ? null
              : { text: life.standing, tone: "quiet" });
  return {
    phase: life.phase,
    waits: life.yours
      ? { kind: "you" }
      : life.waitsOn === null
        ? null
        : { kind: "person", ...life.waitsOn, said: life.words },
    ink: word?.tone === "failed" ? "failed" : life.yours ? "attention" : "own",
    number,
    word,
    reason: life.words === FAILED_WORD ? life.fact : null,
    crew: life.crew,
    yours: life.yours,
    said: saidOnce([
      life.phase === null ? null : WORK_PHASE_WORDS[life.phase],
      number,
      life.words,
      life.fact,
      input.age,
    ]),
  };
}

/** Why a held task's needs broke, as its row and sheet say it. */
export function brokenWords(broken: ReadonlyArray<BoardNeed>): string {
  return listed(
    broken.map((need) => {
      const what = quoted(need.title);
      switch (need.ended) {
        case "failed":
          return `${what} failed`;
        case "stopped":
          return `${what} was stopped`;
        case "dropped":
          return `${what} was dropped`;
        default:
          return `${what} ended`;
      }
    }),
  );
}

/** “A”, “A and B”, “A, B and C”. */
export function listed(said: ReadonlyArray<string>): string {
  if (said.length <= 1) return said.join("");
  return `${said.slice(0, -1).join(", ")} and ${said.at(-1) ?? ""}`;
}

/**
 * The row the keyboard stands on, among the rows shown in order: the one it was moved to last,
 * else the task open in its panel, else the first; `step` moves it one row down (1) or up (-1),
 * held at the list's ends. Enter opens this row, never another.
 */
export function activeTask(
  shown: ReadonlyArray<string>,
  cursor: string | null,
  selected: string | null,
  step: -1 | 0 | 1 = 0,
): string | null {
  const at = [cursor, selected].find((id): id is string => id !== null && shown.includes(id));
  const from = at === undefined ? 0 : shown.indexOf(at);
  return shown[Math.min(shown.length - 1, Math.max(0, from + step))] ?? null;
}

/**
 * A taken task's presses, in the words every surface that offers them says — its Board row, its
 * panel, its conversation's header: Mark done, and Put back (on the Board's queue, for another).
 */
export const TAKEN_TASK_PRESSES = {
  done: "Mark done",
  release: "Put back",
  /** Put back's accessible name: where it goes. */
  releaseName: "Put back on the Board",
  /** What pressing a task's holder on its sheet does: its conversation opens. */
  conversation: "Open its conversation",
} as const;

/** A press the reader makes on a task. */
export type TaskVerb = "drop" | "take" | "review" | "done" | "answer" | "retry";

/**
 * What the reader may do with a task, as its row and its panel offer it: the one press that is
 * their next act (`primary`) — Let its Mate try a failed run again where HQ asks the reader that,
 * Drop a need that broke, Take, Review its change, Mark done, Answer its Mate — and beside it in
 * the panel, the rest the rules let them: Put back, Mark done, Stop. A write under way offers
 * nothing until it lands.
 */
export function taskVerbs(input: {
  readonly row: BoardRow;
  /** The task's verbs as the rules offer them (`boardOffers`); `undefined`: none. */
  readonly offer: BoardTaskOffer | undefined;
  readonly press: RowPress;
}): {
  readonly primary: TaskVerb | null;
  readonly release: boolean;
  readonly done: boolean;
  readonly stop: boolean;
} {
  const { row, offer, press } = input;
  if (offer === undefined || press.kind === "working")
    return { primary: null, release: false, done: false, stop: false };
  const answersOnBoard = row.answer !== undefined && row.question !== null;
  const primary: TaskVerb | null =
    row.status === "failed" && row.need === "retry"
      ? "retry"
      : offer.dropNeed && row.broken.length > 0
        ? "drop"
        : offer.takeInto.length > 0
          ? "take"
          : row.status === "review" && row.change !== null
            ? "review"
            : offer.done && row.answered
              ? "done"
              : answersOnBoard
                ? "answer"
                : null;
  return {
    primary,
    release: offer.release,
    done: offer.done && primary !== "done",
    stop: offer.stop && row.status !== "stopping",
  };
}

/** How a task ended, in the word a broken need says it with; `null` while it has not. */
function endedWord(task: HqAppTask | undefined): string | null {
  if (task === undefined) return null;
  switch (task.state) {
    case "failed":
      return "failed";
    case "stopped":
      return "stopped";
    case "closed":
      return "dropped";
    default:
      return null;
  }
}

/** A task's needs in the Board's words: each task it needs by title, as HQ names it or the read holds it. */
function needsOf(task: HqAppTask, byId: ReadonlyMap<string, HqAppTask>): ReadonlyArray<BoardNeed> {
  return (task.needs ?? []).map((need) => {
    const needed = byId.get(need.taskId);
    return {
      taskId: need.taskId,
      title: need.title ?? needed?.title ?? null,
      state: need.state,
      ended: need.state === "broken" ? endedWord(needed) : null,
    };
  });
}

/** The tasks that wait for each task, by its id: every task whose need on it is not met yet. */
function waitersOf(
  tasks: ReadonlyArray<HqAppTask>,
  byId: ReadonlyMap<string, HqAppTask>,
): ReadonlyMap<string, ReadonlyArray<BoardTaskRef>> {
  const waiting = new Map<string, Array<BoardTaskRef>>();
  for (const task of tasks)
    for (const need of task.needs ?? [])
      if (need.state === "waiting" && byId.has(need.taskId)) {
        const those = waiting.get(need.taskId) ?? [];
        those.push({ taskId: task.id, title: task.title });
        waiting.set(need.taskId, those);
      }
  return waiting;
}

/**
 * What happened to a task so far, from what the Board's read carries, oldest first: where it came
 * from, its needs met, a person taking it or HQ handing it to a pool Mate, each question its Mate
 * asked and each answer its putter gave (who, never what), each edit of its words (who), and how it
 * ended.
 */
export function historyOf(
  task: HqAppTask,
  status: TaskStatus,
  holder: BoardHolder | null,
  holderName: string | null,
  nowMs: number,
  context: BoardContext,
): ReadonlyArray<BoardEvent> {
  const events: Array<{ readonly event: BoardEvent; readonly ms: number }> = [];
  const add = (kind: BoardEvent["kind"], words: string, iso: string | null | undefined) => {
    const at = endedWords(iso ?? null, nowMs);
    if (at === null || iso == null) return;
    events.push({ event: { kind, words, at }, ms: Date.parse(iso) });
  };
  const source = task.source;
  add(
    "put",
    source?.kind === "conversation" || source?.kind === "board"
      ? `Put on board by ${personWords(source.putBy, context)}`
      : `Came from ${task.label}`,
    task.createdAt,
  );
  if (holder?.kind === "person")
    add(
      "taken",
      `Taken by ${holder.name}${holder.mate === null ? "" : ` into ${holder.mate}`}`,
      task.takenAt,
    );
  else if (task.startedAt !== null)
    add("handed", `Handed to ${holderName ?? "a Mate"}`, task.startedAt);
  const putter =
    source?.kind === "conversation" || source?.kind === "board"
      ? personWords(source.putBy, context)
      : "someone";
  for (const event of task.history ?? []) {
    if (event === undefined) continue;
    if (event.kind === "asked")
      add("asked", `${task.mate?.name ?? "Its Mate"} asked: ${event.question}`, event.at);
    else if (event.kind === "answered")
      add("answered", `${putter.charAt(0).toUpperCase()}${putter.slice(1)} answered`, event.at);
    else if (event.kind === "edited")
      add("edited", `Edited by ${personWords(event.by, context)}`, event.at);
    else add("ready", "Its needs were met", event.at);
  }
  add("ended", taskStatusWords(status === "review" ? "done" : status), task.endedAt);
  // Oldest first; moments at one time keep the order they happen in (a stable sort).
  return [...events].sort((a, b) => a.ms - b.ms).map(({ event }) => event);
}

/** “Set up the database”, or “a task that ended” where the read no longer holds it. */
const quoted = (title: string | null) => (title === null ? "a task that ended" : `“${title}”`);

/** How many rows each lane will hold while the Board reads; a lane that will hold none, none. */
export type PredictedBoard = Readonly<Record<Lane, number>>;

/**
 * How many rows each lane will hold, from HQ's navigation while the Board reads, so it keeps its
 * height when the read lands: In progress, a row per Mate on a live task (asking or not), and per
 * task its people took; Backlog, its waiting tasks; Merged, the tasks navigation
 * says merged, and Done, the others it says ended, each up to what it shows. Ready to
 * merge and Live are not predicted (where a merged change stands in production
 * is HQ's positions answer).
 */
export function predictedBoard(
  tasks: ReadonlyArray<HqNavigationMateTask | null | undefined>,
  waiting: number,
  taken = 0,
): PredictedBoard {
  const known = tasks.filter((task) => task != null);
  const working = known.filter((task) => task.ended === undefined || task.ended === "failed");
  const merged = known.filter((task) => task.ended === "merged").length;
  return {
    queued: Math.max(0, waiting),
    progress: working.length + taken,
    review: 0,
    merged: Math.min(RECENT_SHOWN, merged),
    live: 0,
    done: Math.min(RECENT_SHOWN, known.filter((task) => task.ended === "done").length),
    stopped: Math.min(
      RECENT_SHOWN,
      known.filter((task) => task.ended === "closed" || task.ended === "stopped").length,
    ),
  };
}

/** What a write to a task under way says in its row. */
const UNDER_WAY: Readonly<Partial<Record<TaskSourceWrite["kind"], string>>> = {
  "task-stop": "Stopping…",
  "task-need-drop": "Dropping the need…",
  "task-take": "Taking it…",
  "task-release": "Releasing…",
  "task-done": "Marking it done…",
  "task-retry": "Asking it to try again…",
};

/**
 * Where a row's press stands: its Stop asking in the row, this account's write to the task under
 * way, or refused in HQ's words. Otherwise it rests.
 */
export function taskRowPress(input: {
  readonly taskId: string;
  /** The row whose Stop asks now; `null`: none. */
  readonly asking: string | null;
  /** This account's latest write to the task (`appTaskWrites`); absent: none. */
  readonly action: TaskWriteAction | undefined;
}): RowPress {
  if (input.asking === input.taskId) return { kind: "asking" };
  // An edit's save stands in its own fields (`taskWordsPress`).
  const action =
    input.action?.kind === "working" && input.action.verb === "task-edit"
      ? undefined
      : input.action;
  if (action?.kind === "working") return { kind: "working", words: UNDER_WAY[action.verb] ?? "…" };
  if (action?.kind === "failed" || action?.kind === "unresolved")
    return { kind: "refused", words: action.words };
  return { kind: "idle" };
}

/** A Board with no task yet: what a task is for, how one gets here and how it gets done. */
export const NO_TASKS_WORDS = {
  name: "Tasks",
  none: "None yet. Keep work here for later: add a task with New task, or ask a Mate to put one on the Board. Take a task into your Mate when you want it done.",
} as const;

/** What the organization's automated Mates spent this month, against its budget where it set one. */
export function spendLine(limits: HqTaskLimitsView): string {
  const spent = costWords(limits.spentThisMonthUsd);
  const budget = limits.monthlyBudgetUsd;
  if (budget == null) return `${spent} this month`;
  const cap = Number.isInteger(budget) ? `$${String(budget)}` : costWords(budget);
  return `${spent} of ${cap} this month${limits.spentThisMonthUsd >= budget ? " · spent" : ""}`;
}

/** The month's spend in a page's head: its figures, and the share of the budget spent. */
export interface SpendMeter {
  readonly figures: string;
  /** `undefined` where no budget is set: the figure stands alone. */
  readonly share: number | undefined;
}

/**
 * The organization's spend this month in the head of the Board and of a project's page: the figure
 * against the budget ("$9.12 / $50") with the share spent for its meter, or the figure alone where
 * no budget is set.
 */
export function spendMeter(limits: {
  readonly spentThisMonthUsd: number;
  readonly monthlyBudgetUsd: number | null;
}): SpendMeter {
  const spent = costWords(limits.spentThisMonthUsd);
  const budget = limits.monthlyBudgetUsd;
  if (budget == null || budget <= 0) return { figures: spent, share: undefined };
  const cap = Number.isInteger(budget) ? `$${String(budget)}` : costWords(budget);
  return { figures: `${spent} / ${cap}`, share: limits.spentThisMonthUsd / budget };
}

/**
 * Where a task's words stand in its panel: read; edited in place (`editing`, its save under way or
 * refused in HQ's words since it was sent); or its message box open to tell its Mate (`telling`).
 */
export type WordsPress =
  | { readonly kind: "reading" }
  | { readonly kind: "editing"; readonly saving: boolean; readonly refused: string | null }
  | { readonly kind: "telling" };

/**
 * A task's words as its panel draws them: the reader's open edit or message box (`open`, this
 * tab's own, the task it is on and whether a save was sent since it opened) over this account's
 * latest write to the task (`appTaskWrites`).
 */
export function taskWordsPress(input: {
  readonly taskId: string;
  readonly open: {
    readonly taskId: string;
    readonly kind: "editing" | "telling";
    readonly sent: boolean;
  } | null;
  readonly action: TaskWriteAction | undefined;
}): WordsPress {
  const { open, action } = input;
  if (open === null || open.taskId !== input.taskId) return { kind: "reading" };
  if (open.kind === "telling") return { kind: "telling" };
  // Since its save was sent, the task's latest write is that save.
  const edit = open.sent ? action : undefined;
  return {
    kind: "editing",
    saving: edit?.kind === "working" && edit.verb === "task-edit",
    refused: edit?.kind === "failed" || edit?.kind === "unresolved" ? edit.words : null,
  };
}
