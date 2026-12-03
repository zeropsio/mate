/**
 * The application's Board shows the work in its HQ state. The box above it lists questions and
 * the changes that ask the reader, with the next release underneath.
 */
import { shortAge } from "../work/workTime";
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
import type {
  BoardTaskOffer,
  BoardWaitsRead,
  TaskSourceWrite,
  TaskWriteAction,
} from "@t3tools/client-runtime/data";
import { SENDING_TAKEN_WORDS } from "@t3tools/client-runtime/zerops";
import { changeNumberLabel } from "@t3tools/client-runtime/zerops/standingTable";
import type { BoardSource, ConversationSource, MateTaskSource } from "@t3tools/contracts";

import { askAct, type AskAction } from "~/zerops/waiting.logic";
import { pullRequestName } from "~/zerops/automatedMate.logic";
import {
  BUILD_SUMMARY_WORDS,
  changeStatus,
  WORK_STATE_WORDS,
  workState,
  works,
  type WorkState,
  type ChangeStageState,
  type ChangeStatus,
  type ChangePlacement,
  type ReleaseStanding,
} from "@t3tools/client-runtime/zerops";
import {
  answeredByItsMate,
  MARK_DONE_WORDS,
  endedWords,
  linkedTaskStanding,
  recordStatus,
  releasedStatus,
  TASK_STATUS_WORDS,
  taskStatusTone,
  taskInHand,
  taskStatusWords,
  workedWords,
  type OpenTaskChange,
  type TaskStatus,
  type TaskTone,
} from "~/zerops/taskStatus";

import { lineChangeKey } from "../system/projectLine.logic";
import {
  TASK_STOP_NAMES,
  taskWaitsOnReader,
  workLine,
  type TaskLife,
  type TaskLifeTone,
  type TaskStop,
} from "../board/taskLife.logic";
import type { BoardChangeOverview, BoardChangeRow } from "./boardChanges.logic";
import type { BoardView } from "./boardView";
import type { RowPress } from "./projectAutomation.logic";

/** How many tasks Done shows until the rest are asked for, and Merged and Live at least; HQ answers more. */
export const RECENT_SHOWN = 5;

/** How far back Merged and Live show their tasks until the earlier ones are asked for: a week. */
export const LIVE_SHOWN_MS = 7 * 24 * 60 * 60 * 1000;

const mergedThisWeek = (endedAt: string | undefined, nowMs: number) =>
  nowMs - Date.parse(endedAt ?? "") < LIVE_SHOWN_MS;

/** The Board's order and the heading for each work state. */
export type Lane = WorkState;

export const LANES: ReadonlyArray<{ readonly id: Lane; readonly name: string }> = [
  { id: "making", name: WORK_STATE_WORDS.making },
  { id: "checked", name: WORK_STATE_WORDS.checked },
  { id: "notStarted", name: WORK_STATE_WORDS.notStarted },
  { id: "merged", name: WORK_STATE_WORDS.merged },
  { id: "live", name: WORK_STATE_WORDS.live },
  { id: "ended", name: TASK_STOP_NAMES.ended },
];

const isEndedLane = (lane: Lane): lane is "merged" | "live" | "ended" =>
  lane === "merged" || lane === "live" || lane === "ended";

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
  /** How a broken one ended, in a word ("failed", "stopped", "closed"); `null` otherwise. */
  readonly ended: string | null;
}

/** A task the Board names beside another: one that waits for it. */
export interface BoardTaskRef {
  readonly taskId: string;
  readonly title: string;
}

/** One moment of a task, as its history says it: what happened, and how long ago. */
export interface BoardEvent {
  readonly key: string;
  readonly kind: "put" | "taken" | "handed" | "asked" | "answered" | "ready" | "edited" | "ended";
  readonly words: string;
  /** "4m ago", "2d ago". */
  readonly at: string;
}

export interface BoardRow {
  readonly id: string;
  readonly lane: Lane;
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
  /** The latest moment HQ names for this task, in milliseconds, for ordering it alongside changes. */
  readonly latestAt: number;
  readonly endedAt?: string | undefined;
  /** How long its pool Mate reports it worked ("9m"), which is not how long it has had it; `null`: none. */
  readonly worked: string | null;
  readonly cost: string;
  /** Its conversation in Mate, as an in-app path; `null` while none. */
  readonly route: string | null;
  /**
   * A task a person took whose brief still waits in their Mate's conversation behind the turn under
   * way, as HQ says it (`nextOnItsMate`): taken, not started (`taskHeading` says Next).
   */
  readonly briefQueued: boolean;
  /**
   * Its Mate works on it now: a pool Mate while the Board says it works; a person's Mate while it
   * works and this is its task in hand (`taskInHand`), never while it works on another it holds.
   */
  readonly atWork: boolean;
  /**
   * Its Mate answered it without code (`answeredByItsMate`): it waits on its taker's Mark done.
   * Every surface that files or counts it reads this, never its own working.
   */
  readonly answered: boolean;
  /** HQ's identities of the task's linked changes, including where its door links to GitHub. */
  readonly changeKeys?: ReadonlyArray<string> | undefined;
  /** Merged and waiting for production, its changes run on the stage, as HQ's positions say. */
  readonly onStage?: boolean | undefined;
  /** Its pull request on GitHub, else its change in Mate; `null` where it made none. */
  readonly change: {
    readonly label: string;
    /** As its row's line says it, in the grammar of every change's row: "#14", or "PR #358". */
    readonly said: string;
    readonly href: string;
    readonly external: boolean;
  } | null;
  /** Why it failed or stopped, as its Mate or the person who stopped it said; `null`: not said. */
  readonly why: string | null;
  /** What its Mate asks, while it waits on a person's answer; `null`: it asks nothing. */
  readonly question: string | null;
  /** The way to act on a wait HQ addresses to the reader. */
  readonly act?: AskAction | undefined;
  /** The tasks it needs, each with where that need stands; none for most. */
  readonly needs: ReadonlyArray<BoardNeed>;
  /** Its needs that broke: what Drop the need offers to drop. */
  readonly broken: ReadonlyArray<BoardNeed>;
  /** The Board's tasks that wait for this one. */
  readonly waiters: ReadonlyArray<BoardTaskRef>;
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
  readonly waitingTasks: ReadonlyArray<BoardRow>;
  /**
   * Its Mates HQ holds on their last task's open change (`heldOnItsChange`): HQ gives them no task
   * until it is merged or closed.
   */
  readonly blocked: ReadonlyArray<BlockedMate>;
  /** The task read's last sizes, used to predict placeholders while the Board reloads. */
  readonly shown: Readonly<Record<"merged" | "live" | "ended", number>>;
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
 * A task's change, as the board links it: its pull request on GitHub, else its change in Mate, else
 * the latest change a person's Mate linked to the task it took.
 */
function changeLink(task: HqAppTask, context: BoardContext): BoardRow["change"] {
  if (task.pullRequest !== null) {
    const label = pullRequestName(task.pullRequest);
    return { label, said: label, href: task.pullRequest.url, external: true };
  }
  const change = task.change ?? task.changes?.at(-1) ?? null;
  if (change === null) return null;
  const key = lineChangeKey({ repository: change.repo, number: change.number });
  return {
    label: context.changeLabels?.get(key) ?? changeNumberLabel(change.number, undefined),
    said: `#${String(change.number)}`,
    href: changeRoutePath(context.appId ?? "", change.repo, change.number),
    external: false,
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
  release: ReleaseStanding | undefined,
): TaskStatus {
  if (live?.stopping === true || task.state === "stopping") return "stopping";
  if (live?.waiting === true) return "waiting";
  const status = recordStatus(task);
  return releasedStatus(status, release ?? "merged") ?? status;
}

/** What the Board reads besides HQ's tasks: the names it says and what HQ's navigation says now. */
export interface BoardContext {
  readonly appId?: string;
  readonly waits?: BoardWaitsRead;
  readonly waitsOnViewer?: (projectId: string) => boolean;
  readonly mateOwner?: (projectId: string) => string | undefined;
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
  /** What every surface calls a person, by their Zerops user id. */
  readonly personName?: (userId: string) => string | undefined;
  /** A Mate the reader's list holds, by its project: its name; `undefined` where it holds none. */
  readonly mateName?: (projectId: string) => string | undefined;
  /**
   * The conversation a task the reader took was taken into, by the task (`takenConversationsAtom`):
   * the Mate's rows this page holds say it; `undefined` where none does.
   */
  readonly takenConversation?: (taskId: string) => TakenConversationAt | undefined;
  /** Whether a Mate opens for the reader, as HQ says it (`shownMateVisibilityAtom`); none: it does not. */
  readonly mateOpens?: (projectId: string) => boolean;
  /**
   * Whether a person's Mate works now, by its project, as the reader's menu draws its face
   * (`useMatesWorking`); none, or a Mate the menu does not list: at rest.
   */
  readonly working?: (projectId: string) => boolean;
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
  holder?.kind === "person" ? `Taken by ${holder.name}` : TASK_STATUS_WORDS.taken;

/** What a taken task its Mate has not started says (`nextOnItsMate`), wherever it is drawn. */
const NEXT_WORDS = "Next";

/**
 * A row's state in words, where its lane does not already say it: a pool task's start or stop, who
 * took it, or Next while its Mate has not started it (`nextOnItsMate`), as its panel's head says;
 * whom a person's put asks; how an ended task ended. A working pool task says nothing (its face
 * does), nor a queued, waiting or up-for-review one beyond its lane.
 */
function stateOf(
  status: TaskStatus,
  holder: BoardHolder | null,
  task: HqAppTask,
  recipient: string | null,
): string | null {
  switch (status) {
    case "taken":
      return nextOnItsMate(task) ? NEXT_WORDS : takenWords(holder);
    case "starting":
    case "stopping":
      return TASK_STATUS_WORDS[status];
    case "waiting":
      return recipient === null ? TASK_STATUS_WORDS.waiting : `Asks ${recipient}`;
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
      return TASK_STATUS_WORDS[status];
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
  const lanes: Record<Lane, BoardRow[]> = {
    notStarted: [],
    making: [],
    checked: [],
    merged: [],
    live: [],
    ended: [],
  };
  const waitingTasks: BoardRow[] = [];
  const blocked: Array<BlockedMate> = [];
  const live = context.live ?? new Map<string, HqNavigationMateTask>();
  const held = context.held ?? (() => false);
  const byId = new Map(tasks.map((task) => [task.id, task] as const));
  const waiters = waitersOf(tasks, byId);
  // Each person's Mate's task in hand, asked once per Mate.
  const inHand = new Map<string, string | null>();
  const inHandOf = (projectId: string) => {
    if (!inHand.has(projectId)) inHand.set(projectId, taskInHand(tasks, projectId));
    return inHand.get(projectId);
  };
  const askByTask = new Map(
    context.waits?.asksYou
      .filter((wait) => wait.appId === context.appId)
      .map((wait) => [wait.taskId, wait]),
  );
  const heldByTask = new Map(
    context.waits?.heldBroken
      .filter((wait) => wait.appId === context.appId)
      .map((wait) => [wait.taskId, wait]),
  );
  for (const task of tasks) {
    const now = live.get(task.id);
    const release = task.state === "merged" ? context.released?.(task) : undefined;
    const status = liveStatus(task, now, release);
    const linkedStanding =
      status === "review" ? linkedTaskStanding(task.change, context.openChanges) : undefined;
    const needs = needsOf(task, byId);
    const broken = status === "held" ? needs.filter((need) => need.state === "broken") : [];
    const lane = linkedStanding ?? workState({ kind: "task", task }, release);
    const asking = status === "waiting";
    const holder = holderOf(task, context);
    const change = changeLink(task, context);
    const changeKeys = (
      task.change === null ? (task.changes ?? []) : [task.change, ...(task.changes ?? [])]
    ).map(({ repo, number }) => lineChangeKey({ repository: repo, number }));
    const workedMs = now?.workedMs ?? task.workedMs;
    const startedAt = holder?.kind === "person" ? task.takenAt : task.startedAt;
    const time =
      lane === "notStarted"
        ? shortAge(task.createdAt, nowMs)
        : isEndedLane(lane)
          ? (endedWords(task.endedAt, nowMs) ?? "—")
          : // How long its holder has had it, on the history's clock: since a person took it, or
            // since HQ handed it to a pool Mate.
            shortAge(startedAt ?? null, nowMs);
    const age = isEndedLane(lane) ? shortAge(task.endedAt, nowMs) : time;
    const holderName = holder?.kind === "person" ? holder.mate : (holder?.name ?? null);
    const briefQueued = nextOnItsMate(task);
    // A pool Mate's work is the Board's to say; a person's Mate's, its face's in the menu, and
    // only on its task in hand.
    const atWork =
      holder?.kind === "pool"
        ? status === "working"
        : holder?.kind === "person" &&
          context.working?.(holder.projectId) === true &&
          inHandOf(holder.projectId) === task.id;
    const carried = context.takenConversation?.(task.id);
    const asked = askByTask.get(task.id);
    const heldAsk = heldByTask.get(task.id);
    const act =
      asked !== undefined
        ? askAct({ kind: "asked", board: asked })
        : heldAsk !== undefined
          ? askAct({ kind: "held", board: heldAsk })
          : status === "waiting" &&
              holder?.kind === "person" &&
              context.waitsOnViewer?.(holder.projectId) === true
            ? askAct({
                kind: "question",
                mate: {
                  projectId: holder.projectId,
                  environmentId: carried?.environmentId,
                  threadId: carried?.conversationId,
                },
              })
            : undefined;
    const source = task.source;
    const putter =
      source?.kind === "board" || source?.kind === "conversation" ? source.putBy : undefined;
    const recipient =
      broken.length > 0
        ? putter
        : holder?.kind === "person"
          ? holder.userId
          : (putter ?? (holder === null ? undefined : context.mateOwner?.(holder.projectId)));
    const asks =
      act !== undefined
        ? "you"
        : (asking || broken.length > 0) && recipient !== undefined && recipient !== context.viewerId
          ? ((context.personName ?? nobody)(recipient) ?? "someone")
          : null;
    // Done with its change open: a Mate HQ holds waits for it while navigation still names it.
    if (status === "review" && holder?.kind === "pool" && change !== null) {
      if (held(holder.projectId) && now !== undefined)
        blocked.push({ projectId: holder.projectId, change });
    }
    const row: BoardRow = {
      id: task.id,
      lane,
      status,
      ...(linkedStanding === undefined ? {} : { linkedStanding }),
      title: task.title,
      origin: originOf(task, context),
      holder,
      position:
        lane === "notStarted" && status === "queued"
          ? (task.position ?? (context.inLine === false ? null : lanes.notStarted.length + 1))
          : null,
      // Its putter drops the need or stops it (an owner or admin may too).
      state:
        broken.length > 0 ? `Waits on ${asks ?? "a person"}` : stateOf(status, holder, task, asks),
      asks,
      who: whoWords(holderName, time),
      time: time === "—" ? "" : time,
      age: age === "—" ? "" : age,
      latestAt: [
        task.createdAt,
        task.takenAt,
        task.startedAt,
        task.endedAt,
        now?.askedAt,
        task.history?.findLast((event) => event !== undefined)?.at,
      ].reduce((latest, at) => Math.max(latest, Date.parse(at ?? "") || 0), 0),
      endedAt: task.endedAt ?? undefined,
      // A pool Mate's own count of the minutes it worked, which its panel says as such.
      worked: holder?.kind === "pool" && workedMs != null ? workedWords(workedMs) : null,
      // Nothing spent while queued; a person's own Mate spends their subscription, never the
      // organization's budget.
      cost:
        lane === "notStarted" || holder?.kind === "person"
          ? ""
          : costWords(now?.spentUsd ?? task.spentUsd),
      route: taskConversationRoute(task, carried),
      briefQueued,
      atWork,
      // A crew still at it, waiting on someone or paused has not answered it either.
      answered: answeredByItsMate({
        status,
        change,
        briefQueued,
        workingOnIt:
          atWork ||
          task.progress?.state === "working" ||
          task.progress?.state === "waiting" ||
          task.progress?.state === "paused",
      }),
      change,
      ...(changeKeys.length === 0 ? {} : { changeKeys }),
      ...(status === "unreleased" && context.onStage?.(task) === true ? { onStage: true } : {}),
      why: task.state === "failed" || task.state === "stopped" ? task.detail : null,
      // A task whose need broke asks nothing: it waits on its putter to drop the need or stop it.
      question: asking && broken.length === 0 ? task.detail : null,
      act,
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
    };
    lanes[lane].push(row);
    if (asking || broken.length > 0) waitingTasks.push(row);
  }
  // A held task stands after every task the queue hands out, in the order HQ answered them.
  const placeOf = (row: BoardRow) => row.position ?? Number.MAX_SAFE_INTEGER;
  lanes.notStarted.sort((a, b) => placeOf(a) - placeOf(b));
  return {
    lanes,
    blocked,
    waitingTasks,
    shown: {
      merged: lanes.merged.filter((row) => mergedThisWeek(row.endedAt, nowMs)).length,
      live: lanes.live.filter((row) => mergedThisWeek(row.endedAt, nowMs)).length,
      ended: RECENT_SHOWN,
    },
  };
}

/** A change on the Board: HQ's standing of it, and the task it became where the Board holds it. */
export interface BoardChangeItem {
  readonly kind: "change";
  readonly key: string;
  readonly change: BoardChangeRow;
  readonly task: BoardRow | null;
  readonly age?: string;
  readonly stage?: ChangeStatus | undefined;
}

export type BoardStages = ReadonlyMap<string, ChangeStatus>;

/** Stage jobs are matched once per change, for the task-backed and standalone rows. */
export function boardStagesOf(
  changes: ReadonlyArray<HqChange> | undefined,
  placement: ChangePlacement,
  releaseOf?: (change: {
    readonly repository: string;
    readonly number: number;
  }) => ReleaseStanding | undefined,
): BoardStages {
  const stages = new Map<string, ChangeStatus>();
  for (const change of changes ?? []) {
    const key = { repository: change.repo, number: change.number };
    const stage = changeStatus({ ...change, release: releaseOf?.(key) }, undefined, placement);
    if (stage.place === "stage" && stage.build !== undefined) stages.set(lineChangeKey(key), stage);
  }
  return stages;
}

/** One row of a lane: a task, or a change with the task it became. */
export type BoardItem =
  | {
      readonly kind: "task";
      readonly key: string;
      readonly row: BoardRow;
      readonly change?: BoardChangeRow;
      readonly stage?: ChangeStatus | undefined;
    }
  | BoardChangeItem;

const taskItem = (row: BoardRow): BoardItem => ({ kind: "task", key: row.id, row });

const workEndedAt = (item: BoardItem) =>
  item.change?.pull.mergedAt ??
  item.change?.pull.updatedAt ??
  (item.kind === "task" ? item.row.endedAt : undefined) ??
  "";

/** A task's state in the ended lane its change stands in, where the task itself has not said it. */
function endedStatus(
  lane: "merged" | "live" | "ended",
  change: BoardChangeRow,
  status: TaskStatus,
): TaskStatus {
  if (lane === "live") return "live";
  if (lane === "merged") return change.endsMerged ? "merged" : "unreleased";
  return status === "done" || status === "failed" || status === "stopped" ? status : "closed";
}

/** The Board and sidebar draw one app row per work, with the brief joined in by HQ identity. */
export function boardItems(
  read: BoardView["read"],
  sections: BoardChangeOverview | undefined,
  nowMs: number,
  stages?: BoardStages,
): ReadonlyArray<BoardItem> {
  const tasks = read.state === "known" ? Object.values(read.board.lanes).flat() : [];
  const changes = (sections?.rows ?? []).map((row) => ({
    repository: row.pull.repository,
    number: row.pull.number,
    task: row.pull.task,
    row,
  }));
  const open: BoardItem[] = [];
  const terminal: BoardItem[] = [];
  for (const work of works({ tasks, changes })) {
    if (work.kind === "task") {
      (isEndedLane(work.task.lane) ? terminal : open).push(taskItem(work.task));
      continue;
    }
    const { task } = work;
    const change = work.change.row;
    const { pull, status } = change;
    const { phase } = status;
    const key = lineChangeKey(pull);
    const stage = phase === "merged" ? stages?.get(key) : undefined;
    // Keep the task panel as the Board's door for task-backed terminal rows: the task stands
    // where its change does, in that lane's state, so its line is lit at its lane.
    const item: BoardItem =
      task !== null && isEndedLane(phase)
        ? {
            kind: "task",
            key,
            row:
              task.lane === phase
                ? task
                : { ...task, lane: phase, status: endedStatus(phase, change, task.status) },
            change,
            stage,
          }
        : {
            kind: "change",
            key,
            change,
            task,
            age: shortAge(pull.mergedAt ?? pull.updatedAt ?? null, nowMs),
            stage,
          };
    (isEndedLane(phase) ? terminal : open).push(item);
  }
  terminal.sort((left, right) => workEndedAt(right).localeCompare(workEndedAt(left)));
  return [...open, ...terminal];
}

/** Each work goes in its state lane. The Board's separate box keeps its asks. */
export function boardLanes(
  read: BoardView["read"],
  sections: BoardChangeOverview | undefined,
  opened: ReadonlySet<Lane>,
  nowMs = Date.now(),
  stages?: BoardStages,
) {
  const work = boardItems(read, sections, nowMs, stages);
  const waitingTasks = read.state === "known" ? read.board.waitingTasks : [];
  const asked = waitingTasks.filter((row) => row.act !== undefined);
  const boxed = new Set(asked.map((row) => row.id));
  const box = {
    items: [
      ...asked.map(taskItem),
      // What else of a task waits on the reader, as Work files it: an answer to mark done, a crew.
      ...work.filter(
        (item) => item.kind === "task" && !boxed.has(item.row.id) && taskWaitsOnReader(item.row),
      ),
      ...work.filter((item) => item.kind === "change" && item.change.asks),
    ],
    placeholders: read.state === "reading" ? read.predicted.box : 0,
  };
  const listed = LANES.flatMap((lane) => {
    const items = work.filter(
      (item) => (item.kind === "task" ? item.row.lane : item.change.status.phase) === lane.id,
    );
    const placeholders = read.state === "reading" ? read.predicted[lane.id] : 0;
    if (items.length === 0 && placeholders === 0) return [];
    const weekly = lane.id === "merged" || lane.id === "live";
    // Merged and Live hold what merged this week, and never fewer than their latest few: a lane
    // that merged nothing this week still shows its last merges, never a heading over a Show more.
    const week =
      weekly && read.state === "known"
        ? items.filter((item) => mergedThisWeek(workEndedAt(item), nowMs)).length
        : null;
    const fold =
      lane.id === "ended" ? RECENT_SHOWN : week === null ? null : Math.max(week, RECENT_SHOWN);
    const more = fold !== null && items.length > fold;
    const predictedMore =
      read.state !== "reading"
        ? undefined
        : lane.id === "merged"
          ? read.predicted.mergedMore
          : lane.id === "live"
            ? read.predicted.liveMore
            : lane.id === "ended"
              ? read.predicted.doneMore
              : undefined;
    return [
      {
        ...lane,
        named: !(read.state === "reading" && lane.id === "merged"),
        // Merged and Live say how many merged this week while they hold earlier ones too.
        count:
          weekly && more && week !== null && week > 0
            ? `${String(week)} this week`
            : items.length === 0
              ? undefined
              : String(items.length),
        items: more && !opened.has(lane.id) ? items.slice(0, fold) : items,
        earlier: more && fold !== null ? items.length - fold : 0,
        weekly,
        placeholders,
        more,
        pendingMore: predictedMore === true,
      },
    ];
  });
  return { box, lanes: listed };
}

/**
 * How many tasks of the application wait for the reader to answer, as the *Board* door counts them:
 * the box's questions (`live` as `boardOf` reads it). A queued task waits for a Mate, not a person:
 * the door never counts it.
 */
export function boardWaitingCount(
  tasks: ReadonlyArray<HqAppTask>,
  live: ReadonlyMap<string, HqNavigationMateTask>,
): number {
  let count = 0;
  for (const task of tasks) {
    if (liveStatus(task, live.get(task.id), undefined) === "waiting") count += 1;
  }
  return count;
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
 * Mate's); the person whose move a change waits on; or nobody's seat while nobody holds it —
 * queued, waiting for other tasks, merged, live or ended. A task named beside another the Board
 * does not hold (a need) leads with its own mark (`refLead`).
 */
export type RowLead =
  | {
      readonly kind: "mate";
      readonly projectId: string;
      readonly state: "working" | "needs" | "idle";
    }
  | { readonly kind: "person"; readonly userId: string; readonly name: string }
  | { readonly kind: "nobody"; readonly words?: string }
  | { readonly kind: "glyph"; readonly glyph: TaskGlyph };

/** The lead of a task's row (`RowLead`): its Mate while one has it and it is under way; else nobody. */
export function rowLead(row: Pick<BoardRow, "lane" | "status" | "holder">): RowLead {
  const { holder } = row;
  if (holder === null || row.lane === "notStarted" || isEndedLane(row.lane))
    return { kind: "nobody" };
  return {
    kind: "mate",
    projectId: holder.projectId,
    state:
      row.status === "waiting"
        ? "needs"
        : row.status === "working" || row.status === "taken"
          ? "working"
          : "idle",
  };
}

/** The task heading reads its status, including a linked change's work state. */
export function taskHeading(
  status: TaskStatus,
  briefQueued: boolean,
  standing?: WorkState,
): { readonly words: string; readonly tone: TaskTone } {
  if (status === "taken" && briefQueued) return { words: NEXT_WORDS, tone: "quiet" };
  if (status === "working" || status === "starting")
    return { words: WORK_STATE_WORDS.making, tone: "working" };
  if (status === "queued" || status === "held")
    return { words: WORK_STATE_WORDS.notStarted, tone: "quiet" };
  return { words: taskStatusWords(status, standing), tone: taskStatusTone(status) };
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
      glyph: need.ended === "stopped" ? "stopped" : need.ended === "failed" ? "failed" : "closed",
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

/** A task can carry several changes. Its row shows trouble or work underway before success. */
function taskStage(
  row: Pick<BoardRow, "changeKeys" | "onStage">,
  stages: BoardStages | undefined,
): ChangeStageState["kind"] | undefined {
  const linked = row.changeKeys?.map((key) => stages?.get(key)?.build?.kind) ?? [];
  if (linked.includes("failed")) return "failed";
  if (linked.includes("building")) return "building";
  if (linked.includes("waiting")) return "waiting";
  if (row.onStage === true || (linked.length > 0 && linked.every((state) => state === "live")))
    return "live";
  return undefined;
}

/**
 * Where a merged task's changes stand on Stage, in a line's words (`BUILD_SUMMARY_WORDS`), and
 * whether its deploy failed there; `null` while nothing says.
 */
export function taskStageWords(
  row: Pick<BoardRow, "changeKeys" | "onStage">,
  stages: BoardStages | undefined,
): { readonly words: string; readonly failed: boolean } | null {
  const stage = taskStage(row, stages);
  return stage === undefined
    ? null
    : { words: BUILD_SUMMARY_WORDS.stage[stage], failed: stage === "failed" };
}

/** A row's one word beside its line, in its ink: wrong, waiting on the reader, or a press under way. */
export interface RowWord {
  readonly text: string;
  readonly tone: "attention" | "failed" | "quiet";
}

/**
 * A piece of work's look on the Board, its lead aside: its line (`workLine`) lit at the lane it
 * stands in, in its state's ink, breathing while work runs there; at most one word beside it; and
 * all it could say besides — whose, its number, where it stands in words, what comes next, how
 * long — said on the line's hover (`said`).
 */
export interface RowLook {
  readonly stops: ReadonlyArray<TaskStop>;
  readonly at: number;
  readonly tone: TaskLifeTone;
  readonly pulse: boolean;
  readonly word: RowWord | null;
  readonly said: string;
}

const capitalized = (said: string): string => said.charAt(0).toUpperCase() + said.slice(1);

/**
 * A change's ink on its lit stop: failed red; a conflict, or a move that waits on the reader,
 * amber; a build under way blue and breathing; merged and live green, checked green; a Draft
 * being made blue; ended grey.
 */
function changeTone(change: BoardChangeRow, status: ChangeStatus): Pick<RowLook, "tone" | "pulse"> {
  if (status.kind === "failed") return { tone: "danger", pulse: false };
  if (change.stuck || change.asks) return { tone: "warning", pulse: false };
  if (status.kind === "building" || status.kind === "waiting") return { tone: "info", pulse: true };
  switch (status.phase) {
    case "checked":
    case "merged":
    case "live":
      return { tone: "success", pulse: false };
    case "making":
      return { tone: "info", pulse: false };
    case "notStarted":
    case "ended":
      return { tone: "neutral", pulse: false };
  }
}

/**
 * A row's look (`RowLook`): a task's from its life (`taskLife`), a change's — a Draft with no task,
 * or a task's Draft standing in for it in the lane the change stands in — from where the change
 * stands. Its one word only where something is wrong (a failure, a conflict, a refused press) or
 * waits on the reader with no press of theirs on the row, and a press of theirs under way.
 */
export function rowLook(input: {
  readonly item:
    | { readonly kind: "task"; readonly life: TaskLife; readonly change?: BoardChangeRow }
    | { readonly kind: "change"; readonly change: BoardChangeRow; readonly status: ChangeStatus };
  /** Merged, its changes' Stage build in a line's words (`taskStageWords`); none: not said. */
  readonly stage?: { readonly words: string; readonly failed: boolean } | null | undefined;
  readonly press: RowPress;
  /** The row ends with a press of the reader's: it says what waits on them. */
  readonly pressed: boolean;
  readonly age: string;
}): RowLook {
  const { item, press } = input;
  const said = (parts: ReadonlyArray<string | null | undefined>, stop: string) =>
    [stop, ...parts]
      .filter((part): part is string => part != null && part !== "")
      .filter((part, at, all) => all.indexOf(part) === at)
      .join(" · ");
  const pressWord: RowWord | null =
    press.kind === "refused"
      ? { text: press.words, tone: "failed" }
      : press.kind === "working"
        ? { text: press.words ?? "…", tone: "quiet" }
        : null;
  if (item.kind === "change") {
    const { change, status } = item;
    const line = workLine(status.phase, change.endsMerged);
    const stop = TASK_STOP_NAMES[status.phase];
    const ongoing = status.kind === "building" || status.kind === "waiting";
    return {
      ...line,
      ...changeTone(change, status),
      word:
        pressWord ??
        (status.kind === "failed"
          ? { text: capitalized(status.short), tone: "failed" }
          : change.stuck
            ? { text: capitalized(status.short), tone: "attention" }
            : null),
      said: said(
        [change.who, change.numberLabel, status.short, ongoing ? null : change.next, input.age],
        stop,
      ),
    };
  }
  const { life, change } = item;
  const stop = TASK_STOP_NAMES[life.stops[life.at] ?? "notStarted"];
  const word: RowWord | null =
    pressWord ??
    (input.stage?.failed === true
      ? { text: input.stage.words, tone: "failed" }
      : life.tone === "danger"
        ? { text: life.words, tone: "failed" }
        : life.yours && !input.pressed
          ? { text: life.words, tone: "attention" }
          : null);
  return {
    stops: life.stops,
    at: life.at,
    tone: life.tone,
    pulse: life.pulse,
    word,
    // Its fact names its change's number where it made one.
    said: said([change?.who, life.words, life.fact, input.age], stop),
  };
}

/**
 * What broke of a held task's needs, as its row and its panel say it: “Store balances” was
 * stopped, “A” failed and “B” was closed unmerged.
 */
export function brokenWords(broken: ReadonlyArray<BoardNeed>): string {
  return listed(
    broken.map((need) => {
      const what = quoted(need.title);
      switch (need.ended) {
        case "failed":
          return `${what} failed`;
        case "stopped":
          return `${what} was stopped`;
        case "closed unmerged":
          return `${what} was closed unmerged`;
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
 * The key of a row the Board draws, one per row: a question or a change in the box apart from
 * the same work's row in its lane. The keyboard walks rows by it and their motion follows it, so a
 * read with equal data draws the same rows under the same keys.
 */
export function boardRowKey(item: BoardItem, inBox: boolean): string {
  return inBox ? `box:${item.key}` : item.key;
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
  done: MARK_DONE_WORDS,
  release: "Put back",
  /** Put back's accessible name: where it goes. */
  releaseName: "Put back on the Board",
} as const;

/** A press the reader makes on a task. */
export type TaskVerb = "open" | "drop" | "take" | "review" | "done";

/**
 * What the reader may do with a task, as its row and its panel offer it: the one press that is
 * their next act (`primary`, the row's only press) — open a Take whose conversation did not open,
 * drop a need that broke, Take, Review its change, Mark done once its Mate answered it — and beside it in
 * the panel, the rest the rules let them: Put back, Mark done, Stop, and opening its conversation. A
 * write under way offers nothing until it lands.
 */
export function taskVerbs(input: {
  readonly row: BoardRow;
  /** The task's verbs as the rules offer them (`boardOffers`); `undefined`: none. */
  readonly offer: BoardTaskOffer | undefined;
  readonly press: RowPress;
  /** HQ took it for the reader, but none of their Mate's conversations carries it. */
  readonly stranded: boolean;
}): {
  readonly primary: TaskVerb | null;
  readonly release: boolean;
  readonly done: boolean;
  readonly stop: boolean;
  readonly conversation: boolean;
} {
  const { row, offer, press, stranded } = input;
  if (offer === undefined || press.kind === "working")
    return {
      primary: null,
      release: false,
      done: false,
      stop: false,
      conversation: row.route !== null && row.act?.kind !== "conversation",
    };
  const primary: TaskVerb | null = stranded
    ? "open"
    : offer.dropNeed && row.broken.length > 0
      ? "drop"
      : offer.takeInto.length > 0
        ? "take"
        : row.status === "review" && row.change !== null
          ? "review"
          : // Mark done is the taker's move once its Mate answered it; while its Mate works on it,
            // it stays beside the rest (`done`).
            offer.done && row.answered
            ? "done"
            : null;
  return {
    primary,
    release: offer.release,
    done: offer.done && primary !== "done",
    stop:
      offer.stop &&
      row.status !== "stopping" &&
      !(row.act?.kind === "press" && row.act.held !== undefined),
    conversation: row.route !== null && row.act?.kind !== "conversation",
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
      return "closed unmerged";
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
  const occurrences = new Map<string, number>();
  const add = (kind: BoardEvent["kind"], words: string, iso: string | null | undefined) => {
    const at = endedWords(iso ?? null, nowMs);
    if (at === null || iso == null) return;
    const moment = `${kind}:${iso}`;
    const occurrence = occurrences.get(moment) ?? 0;
    occurrences.set(moment, occurrence + 1);
    events.push({
      event: { key: `${moment}:${occurrence}`, kind, words, at },
      ms: Date.parse(iso),
    });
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
export type PredictedBoard = Readonly<Record<Lane | "box", number>>;

/** Placeholder counts from HQ navigation while the Board read is underway. */
export function predictedBoard(
  tasks: ReadonlyArray<HqNavigationMateTask | null | undefined>,
  waiting: number,
  taken = 0,
): PredictedBoard {
  const known = tasks.filter((task) => task != null);
  const live = known.filter((task) => task.ended === undefined);
  const asking = live.filter((task) => task.waiting === true).length;
  const merged = known.filter((task) => task.ended === "merged").length;
  return {
    notStarted: Math.max(0, waiting),
    making: live.length + taken,
    box: asking,
    checked: 0,
    merged: Math.min(RECENT_SHOWN, merged),
    live: 0,
    ended: Math.min(RECENT_SHOWN, known.length - live.length - merged),
  };
}

/** What a write to a task under way says in its row. */
const UNDER_WAY: Readonly<Partial<Record<TaskSourceWrite["kind"], string>>> = {
  "task-stop": "Stopping…",
  "task-need-drop": "Dropping the need…",
  "task-take": "Taking it…",
  "task-release": "Releasing…",
  "task-done": "Marking it done…",
};

/**
 * Where a row's press stands: its Stop asking in the row, this account's write to the task under
 * way (in words) or its Take's conversation opening, refused in HQ's words or the Take stranded in
 * its own; else at rest.
 */
export function taskRowPress(input: {
  readonly taskId: string;
  /** The row whose Stop asks now; `null`: none. */
  readonly asking: string | null;
  /** This account's latest write to the task (`appTaskWrites`); absent: none. */
  readonly action: TaskWriteAction | undefined;
  /**
   * Where its Take's conversation stands: this tab opening it (`useTakeOpenings`), or stranded,
   * none of its Mate's conversations carrying it (`strandedTakes`); absent: neither.
   */
  readonly opening?:
    | { readonly kind: "opening" }
    | { readonly kind: "stranded"; readonly words: string }
    | undefined;
}): RowPress {
  if (input.asking === input.taskId) return { kind: "asking" };
  const { opening } = input;
  // An edit's save stands in its own fields (`taskWordsPress`).
  const action =
    input.action?.askedAt !== undefined ||
    (input.action?.kind === "working" && input.action.verb === "task-edit")
      ? undefined
      : input.action;
  if (opening?.kind === "opening") return { kind: "working", words: SENDING_TAKEN_WORDS };
  if (opening?.kind === "stranded") return { kind: "refused", words: opening.words };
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

/**
 * The Board's pool in one line, under its title: its automated Mates by name, which of them are
 * free to take the next task — none, the ones that are, or all — and the organization's spend this
 * month (`spend`, `spendLine`); a Mate counts as busy while it is on a task, asks the person, or HQ
 * holds it on a change that waits for review (`held`, by project). A Board no automated Mate
 * works has no pool line: automated Mates are the project's, added with its Mates.
 */
export function poolLine(
  pool: ReadonlyArray<{
    readonly projectId: string;
    readonly name: string;
    readonly automation: {
      readonly task: { readonly done?: true | undefined } | null;
    };
  }>,
  held: ReadonlySet<string>,
  spend: string | null,
): string {
  const free = pool.filter(
    ({ projectId, automation }) =>
      !held.has(projectId) && (automation.task === null || automation.task.done === true),
  );
  const freeWords =
    free.length === 0
      ? "none free"
      : free.length === pool.length
        ? pool.length === 1
          ? "free"
          : pool.length === 2
            ? "both free"
            : "all free"
        : `${listed(free.map(({ name }) => name))} free`;
  return [listed(pool.map(({ name }) => name)), freeWords, ...(spend === null ? [] : [spend])].join(
    " · ",
  );
}

/** What the organization's automated Mates spent this month, against its budget where it set one. */
export function spendLine(limits: HqTaskLimitsView): string {
  const spent = costWords(limits.spentThisMonthUsd);
  const budget = limits.monthlyBudgetUsd;
  if (budget == null) return `${spent} this month`;
  const cap = Number.isInteger(budget) ? `$${String(budget)}` : costWords(budget);
  return `${spent} of ${cap} this month${limits.spentThisMonthUsd >= budget ? " · spent" : ""}`;
}

/**
 * Where a task's words stand in its panel: read; edited in place (`editing`, its save under way or
 * refused in HQ's words since it was sent).
 */
export type WordsPress =
  | { readonly kind: "reading" }
  | { readonly kind: "editing"; readonly saving: boolean; readonly refused: string | null };

/**
 * A task's words as its panel draws them: the reader's open edit (`open`, this
 * tab's own, the task it is on and whether a save was sent since it opened) over this account's
 * latest write to the task (`appTaskWrites`).
 */
export function taskWordsPress(input: {
  readonly taskId: string;
  readonly open: {
    readonly taskId: string;
    readonly sent: boolean;
  } | null;
  readonly action: TaskWriteAction | undefined;
}): WordsPress {
  const { open, action } = input;
  if (open === null || open.taskId !== input.taskId) return { kind: "reading" };
  // Since its save was sent, the task's latest write is that save.
  const edit = open.sent ? action : undefined;
  return {
    kind: "editing",
    saving: edit?.kind === "working" && edit.verb === "task-edit",
    refused: edit?.kind === "failed" || edit?.kind === "unresolved" ? edit.words : null,
  };
}
