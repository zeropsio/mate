/**
 * An application's Board, in words. One box holds what waits on the reader (`boardBox`): its Mates'
 * questions, the changes that ask them, and the next release. Under it the lanes: In progress,
 * Ready to merge, Queued (by place, then the tasks that wait for others), then what ended — On main,
 * Live or Merged, and Done. A task and the change it became are one row. Every row says one line
 * under its title (`rowLine`, `changeLine`): who, its change's number, and where it stands. The
 * Board's head names its automated Mates, which are free, and the organization's spend this month
 * against its budget (`poolLine`).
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
import type {
  BoardTaskOffer,
  TaskSourceWrite,
  TaskWriteAction,
} from "@t3tools/client-runtime/data";
import { SENDING_TAKEN_WORDS } from "@t3tools/client-runtime/zerops";
import {
  changeNumberLabel,
  TASK_CHANGE_WORDS,
  type TaskChangeStanding,
} from "@t3tools/client-runtime/zerops/standingTable";
import type { BoardSource, ConversationSource } from "@t3tools/contracts";

import { pullRequestName } from "~/zerops/automatedMate.logic";
import {
  BUILD_SUMMARY_WORDS,
  CHANGE_PLACE_WORDS,
  changeStatus,
  type ChangeStageState,
  type ChangeStatus,
  type ChangePlacement,
  type ReleaseStanding,
} from "@t3tools/client-runtime/zerops";
import {
  endedWords,
  linkedTaskStanding,
  recordStatus,
  releasedStatus,
  TASK_STATUS_WORDS,
  taskStatusTone,
  taskStatusWords,
  workedWords,
  type OpenTaskChange,
  type TaskStatus,
  type TaskTone,
} from "~/zerops/taskStatus";

import { lineChangeKey } from "../system/projectLine.logic";
import type { BoardChangeOverview, BoardChangeRow } from "./boardChanges.logic";
import type { BoardView } from "./boardView";
import type { RowPress } from "./projectAutomation.logic";

/** How many tasks the merged lane and Done each show until the rest are asked for; HQ answers more. */
export const RECENT_SHOWN = 5;

/**
 * How far back the application's last lane (Live, or Merged where it has no production Mate
 * delivers to) shows its tasks until the earlier ones are asked for: a week.
 */
export const LIVE_SHOWN_MS = 7 * 24 * 60 * 60 * 1000;

/** The Board's lanes. */
export type Lane =
  | "queued"
  | "progress"
  | "waiting"
  | "review"
  | "main"
  | "live"
  | "final"
  | "done";

/**
 * The lanes in the order the Board draws them: what waits for the reader first (its box, never a
 * lane of its own), then what is under way and what is ready to merge, then what is next in line,
 * then what ended: merged and waiting for production (`main`), live in production, merged where the
 * application has no production Mate delivers to (`final`: the merge is the last step Mate
 * confirms, so an application shows Live or Merged as its last lane, never both), or any other way
 * (Done, a merged task whose production says nothing more among them). Each lane takes its name
 * from the words its statuses say.
 */
export const LANES: ReadonlyArray<{ readonly id: Lane; readonly name: string }> = [
  { id: "waiting", name: TASK_STATUS_WORDS.waiting },
  { id: "progress", name: TASK_STATUS_WORDS.taken },
  { id: "review", name: TASK_CHANGE_WORDS.accepted },
  { id: "queued", name: "Queued" },
  { id: "main", name: TASK_STATUS_WORDS.unreleased },
  { id: "live", name: TASK_STATUS_WORDS.live },
  { id: "final", name: TASK_STATUS_WORDS.final },
  { id: "done", name: "Done" },
];

/** A lane of ended tasks, which shows its latest few until the rest are asked for (`Board.shown`). */
export const isEndedLane = (lane: Lane): boolean =>
  lane === "main" || lane === "live" || lane === "final" || lane === "done";

const LANE_NAME = Object.fromEntries(LANES.map((lane) => [lane.id, lane.name])) as Readonly<
  Record<Lane, string>
>;

/** The lane a status stands in. */
export function laneOf(status: TaskStatus, standing?: TaskChangeStanding): Lane {
  switch (status) {
    case "held":
    case "queued":
      return "queued";
    case "taken":
    case "starting":
    case "working":
    case "stopping":
      return "progress";
    case "waiting":
      return "waiting";
    case "review":
      return standing === "accepted" ? "review" : "progress";
    case "unreleased":
      return "main";
    case "live":
      return "live";
    case "final":
      return "final";
    case "merged":
    case "closed":
    case "done":
    case "failed":
    case "stopped":
      return "done";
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
  readonly words: string;
  /** Who put it, for a person's Put on board or New task: "you", their name; `null` otherwise. */
  readonly putBy: string | null;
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
  readonly kind: "put" | "taken" | "handed" | "asked" | "answered" | "ready" | "edited" | "ended";
  readonly words: string;
  /** "4m ago", "2d ago". */
  readonly at: string;
}

export interface BoardRow {
  readonly id: string;
  readonly lane: Lane;
  readonly status: TaskStatus;
  readonly linkedStanding?: TaskChangeStanding | undefined;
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
  /**
   * A task a person took whose brief still waits in their Mate's conversation behind the turn under
   * way, as HQ says it (`nextOnItsMate`): taken, not started (`laneState` says Next).
   */
  readonly briefQueued: boolean;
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
  /**
   * Its putter answers it here, in its row: a task put on the Board itself, which has no chat. A
   * task put from a conversation is answered on its card in that chat, never here.
   */
  readonly answeredHere: boolean;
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
   * A taken task's crew, as its Mate last told HQ: its words (`crewWords`), the Mate it works in,
   * and whether that Mate opens for the reader, whose press then leads to its Crew tab; `null`
   * where its Mate told none.
   */
  readonly crew: {
    readonly words: string;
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
   * How many rows each ended lane shows until the rest are asked for: the last lane (Live or
   * Merged), the tasks that merged this week (`LIVE_SHOWN_MS`); the merged lane and Done, their
   * latest few (`RECENT_SHOWN`).
   */
  readonly shown: Readonly<Record<"main" | "live" | "final" | "done", number>>;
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
      words: task.label,
      putBy: null,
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
  if (source.kind === "board")
    return { words, putBy, chat: null, full: words, url: null, conversation: null };
  const mate = (context.mateName ?? nobody)(source.mateProjectId);
  return {
    words,
    putBy,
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
  context: BoardContext,
): string | null {
  switch (status) {
    case "taken":
      return nextOnItsMate(task) ? NEXT_WORDS : takenWords(holder);
    case "starting":
    case "stopping":
      return TASK_STATUS_WORDS[status];
    case "waiting":
      return `Asks ${askedOf(task, context)}`;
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
 * A taken task's crew in words, as its Mate last told HQ, for the reader (`taker`: "you" where they
 * took it, else the taker's name): how many of its pieces are done while at work, whom it waits on,
 * paused, finished or stopped. A crew with no piece yet says no count.
 */
export function crewWords(progress: HqTaskProgress, taker: string): string {
  const count =
    progress.total === 0 ? null : `${String(progress.done)} of ${String(progress.total)}`;
  const joined = (state: string) => (count === null ? state : `${state} · ${count}`);
  switch (progress.state) {
    case "working":
      return count === null
        ? "Crew at work"
        : `Crew · ${count} ${progress.total === 1 ? "piece" : "pieces"} done`;
    case "waiting":
      return taker === "you" ? "Needs you" : `Waits on ${taker}`;
    case "paused":
      return joined("Crew paused");
    case "finished":
      return "Crew finished";
    case "stopped":
      return joined("Crew stopped");
  }
}

/** Whom a waiting task's Mate asks: the person who put it, else the reader. */
function askedOf(task: HqAppTask, context: BoardContext): string {
  return task.source?.kind === "conversation" || task.source?.kind === "board"
    ? personWords(task.source.putBy, context)
    : "you";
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
    waiting: [],
    review: [],
    main: [],
    live: [],
    final: [],
    done: [],
  };
  const blocked: Array<BlockedMate> = [];
  const live = context.live ?? new Map<string, HqNavigationMateTask>();
  const held = context.held ?? (() => false);
  const byId = new Map(tasks.map((task) => [task.id, task] as const));
  const waiters = waitersOf(tasks, byId);
  for (const task of tasks) {
    const now = live.get(task.id);
    const status = liveStatus(task, now, context.released);
    const linkedStanding =
      status === "review" ? linkedTaskStanding(task.change, context.openChanges) : undefined;
    const needs = needsOf(task, byId);
    const broken = status === "held" ? needs.filter((need) => need.state === "broken") : [];
    // A held task whose need broke waits on a person: drop that need, or stop the task.
    const lane = broken.length > 0 ? "waiting" : laneOf(status, linkedStanding);
    const holder = holderOf(task, context);
    const change = changeLink(task, context);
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
      status,
      ...(linkedStanding === undefined ? {} : { linkedStanding }),
      title: task.title,
      origin: originOf(task, context),
      holder,
      position:
        lane === "queued" && status !== "held" && context.inLine !== false
          ? (task.position ?? lanes.queued.length + 1)
          : null,
      // Its putter drops the need or stops it (an owner or admin may too).
      state:
        broken.length > 0
          ? task.source?.kind === "conversation"
            ? `Waits on ${personWords(task.source.putBy, context)}`
            : "Waits on a person"
          : stateOf(status, holder, task, context),
      asks: lane === "waiting" && broken.length === 0 ? askedOf(task, context) : null,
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
      briefQueued: nextOnItsMate(task),
      change,
      ...(changeKeys.length === 0 ? {} : { changeKeys }),
      ...(lane === "main" && context.onStage?.(task) === true ? { onStage: true } : {}),
      why: task.state === "failed" || task.state === "stopped" ? task.detail : null,
      // A task whose need broke asks nothing: it waits on its putter to drop the need or stop it.
      question: lane === "waiting" && broken.length === 0 ? task.detail : null,
      answeredHere: task.source?.kind === "board",
      needs,
      broken,
      waiters: waiters.get(task.id) ?? [],
      brief: task.brief ?? null,
      result: task.result ?? null,
      history: historyOf(task, status, holder, holderName, nowMs, context),
      crew:
        holder?.kind === "person" && task.progress != null
          ? {
              words: crewWords(task.progress, holder.name),
              projectId: holder.projectId,
              opens: context.mateOpens?.(holder.projectId) === true,
            }
          : null,
    });
  }
  // A held task stands after every task the queue hands out, in the order HQ answered them.
  const placeOf = (row: BoardRow) => row.position ?? Number.MAX_SAFE_INTEGER;
  lanes.queued.sort((a, b) => placeOf(a) - placeOf(b));
  const endedAt = new Map(tasks.map((task) => [task.id, task.endedAt] as const));
  const thisWeek = (rows: ReadonlyArray<BoardRow>) =>
    rows.filter((row) => {
      const at = Date.parse(endedAt.get(row.id) ?? "");
      return Number.isFinite(at) && nowMs - at < LIVE_SHOWN_MS;
    }).length;
  return {
    lanes,
    blocked,
    shown: {
      main: RECENT_SHOWN,
      live: thisWeek(lanes.live),
      final: thisWeek(lanes.final),
      done: RECENT_SHOWN,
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
  | { readonly kind: "task"; readonly key: string; readonly row: BoardRow }
  | BoardChangeItem;

const taskItem = (row: BoardRow): BoardItem => ({ kind: "task", key: row.id, row });

/** What On main says under its heading: what its rows have in common. */
export const MAIN_LANE_NOTE = "Merged, not released yet.";

/**
 * The task a change became, among the tasks still open: the one HQ names on the change, else the
 * one that names the change among its own.
 */
function taskOfChange(change: BoardChangeRow, open: ReadonlyArray<BoardRow>): BoardRow | null {
  const id = change.pull.task?.id;
  const key = lineChangeKey(change.pull);
  return (
    open.find((row) => row.id === id) ??
    open.find((row) => row.changeKeys?.includes(key) === true) ??
    null
  );
}

/**
 * The Board as its page draws it. The box (`box`): its Mates' questions and needs that broke, then
 * the changes that ask the reader. Then the lanes, each with its rows: a change and the task it
 * became one row, the task leaving the lane it stood in. Drafts lead In progress and accepted
 * changes lead Ready to merge. An ended lane shows its latest few (`Board.shown`) until the reader opens it
 * (`opened`); Live and Merged show the ones that merged this week, never fewer than their latest
 * few, and count the week's while they hold earlier ones too. While the Board reads, the box
 * and each lane hold the rows navigation says will land, and the merged lane is unnamed: which of
 * On main, Live or Merged its tasks stand in is HQ's positions answer.
 */
export function boardLanes(
  read: BoardView["read"],
  sections: BoardChangeOverview | undefined,
  opened: ReadonlySet<Lane>,
  nowMs = Date.now(),
  stages?: BoardStages,
) {
  const lanes = read.state === "known" ? read.board.lanes : undefined;
  const open = lanes === undefined ? [] : [...lanes.progress, ...lanes.review];
  const absorbed = new Set<string>();
  const changeItem = (change: BoardChangeRow): BoardChangeItem => {
    const task = taskOfChange(change, open);
    if (task !== null) absorbed.add(task.id);
    return { kind: "change", key: lineChangeKey(change.pull), change, task };
  };
  const asks = (sections?.waiting ?? []).map(changeItem);
  const progress = (sections?.inProgress ?? []).map(changeItem);
  const review = (sections?.inReview ?? []).map(changeItem);
  const taskIds = new Set<string>();
  const linkedChanges = new Set<string>();
  if (lanes !== undefined) {
    for (const tasks of Object.values(lanes)) {
      for (const task of tasks) {
        taskIds.add(task.id);
        for (const key of task.changeKeys ?? []) linkedChanges.add(key);
      }
    }
  }
  const merged = (read.state === "reading" ? [] : (sections?.merged ?? [])).flatMap((change) => {
    const key = lineChangeKey(change.pull);
    const id = change.pull.task?.id;
    if (linkedChanges.has(key) || (id !== undefined && taskIds.has(id))) return [];
    const status = releasedStatus("merged", change.release) ?? "merged";
    return [
      {
        lane: laneOf(status),
        at: change.pull.mergedAt ?? "",
        item: {
          kind: "change",
          key,
          change,
          task: null,
          age: shortAge(change.pull.mergedAt ?? null, nowMs),
          stage: status === "live" ? undefined : stages?.get(key),
        } satisfies BoardChangeItem,
      },
    ];
  });
  const box = {
    items: [...(lanes?.waiting ?? []).map(taskItem), ...asks],
    placeholders: read.state === "reading" ? read.predicted.waiting : 0,
  };
  const listed = LANES.flatMap((lane) => {
    if (lane.id === "waiting") return [];
    const tasks = (lanes?.[lane.id] ?? []).filter((row) => !absorbed.has(row.id));
    const landed = merged.filter((change) => change.lane === lane.id);
    const tasksInLane =
      landed.length === 0
        ? tasks.map(taskItem)
        : [...tasks.map((task) => ({ at: task.endedAt ?? "", item: taskItem(task) })), ...landed]
            .sort((left, right) => right.at.localeCompare(left.at))
            .map(({ item }) => item);
    const changes = lane.id === "progress" ? progress : lane.id === "review" ? review : [];
    const items = [...changes, ...tasksInLane];
    const placeholders = read.state === "reading" ? read.predicted[lane.id] : 0;
    if (items.length === 0 && placeholders === 0) return [];
    const weekly = lane.id === "live" || lane.id === "final";
    // Live and Merged hold what merged this week, and never fewer than their latest few: a lane
    // that merged nothing this week still shows its last merges, never a heading over a Show more.
    const week =
      read.state === "known" && isEndedLane(lane.id)
        ? read.board.shown[lane.id as keyof Board["shown"]] +
          (weekly ? landed.filter(({ at }) => nowMs - Date.parse(at) < LIVE_SHOWN_MS).length : 0)
        : null;
    const fold = week === null ? null : weekly ? Math.max(week, RECENT_SHOWN) : week;
    const more = fold !== null && items.length > fold;
    const predictedMore =
      read.state !== "reading"
        ? undefined
        : lane.id === "main"
          ? read.predicted.mainMore
          : lane.id === "live"
            ? read.predicted.liveMore
            : lane.id === "done"
              ? read.predicted.doneMore
              : undefined;
    return [
      {
        ...lane,
        named: !(read.state === "reading" && lane.id === "main"),
        // Live and Merged say how many merged this week while they hold earlier ones too.
        count:
          weekly && more && week !== null && week > 0
            ? `${String(week)} this week`
            : items.length === 0
              ? undefined
              : String(items.length),
        note: lane.id === "main" ? MAIN_LANE_NOTE : null,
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
    if (laneOf(liveStatus(task, live.get(task.id), undefined)) === "waiting") count += 1;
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
 * What leads a row: the Mate that has it, wearing the task's state — at work, asking, or at rest —
 * a pool Mate or the Mate a person took it into (the work is the Mate's: the person is said in
 * words); and where no Mate has it now (queued, waiting for others, ended), the task's glyph.
 */
export type RowLead =
  | {
      readonly kind: "mate";
      readonly projectId: string;
      readonly state: "working" | "needs" | "idle";
    }
  | { readonly kind: "glyph"; readonly glyph: TaskGlyph };

/** The lead of a row (`RowLead`). */
export function rowLead(row: Pick<BoardRow, "lane" | "status" | "holder">): RowLead {
  if (isEndedLane(row.lane)) return { kind: "glyph", glyph: endedGlyph(row.status) };
  const { holder } = row;
  if (holder !== null && row.lane !== "queued")
    return {
      kind: "mate",
      projectId: holder.projectId,
      state:
        row.lane === "waiting"
          ? "needs"
          : row.status === "working" || row.status === "taken"
            ? "working"
            : "idle",
    };
  if (row.status === "held") return { kind: "glyph", glyph: "held" };
  return { kind: "glyph", glyph: row.status === "review" ? "done" : "queued" };
}

/** How an ended task's glyph says it ended. */
function endedGlyph(status: TaskStatus): TaskGlyph {
  switch (status) {
    case "failed":
    case "stopped":
    case "closed":
      return status;
    case "live":
      return "live";
    case "merged":
    case "unreleased":
    case "final":
      // A merge wears the change marks' own, so the merged lanes never read as one list with Done.
      return "merged";
    default:
      return "done";
  }
}

/** What each lane's word means, as the surfaces that head a task draw it beside its dot. */
const LANE_TONE: Readonly<Record<Exclude<Lane, "done">, TaskTone>> = {
  waiting: "needs",
  progress: "working",
  review: "review",
  queued: "quiet",
  main: "finished",
  live: "finished",
  final: "finished",
};

/**
 * Where a task stands, as every surface that heads it says it — its panel on the Board, its card
 * and bar in its conversation: the name of the lane the Board stands it in, in that lane's tone,
 * so a task under Ready to merge says Ready to merge wherever it is drawn, whoever has it (who does
 * is a fact of its own), and one whose change merged says where it stands: On main, Live, or
 * Merged where Mate delivers to no production. Done holds every other ended task, so there it says
 * how it ended; a stop under way says Stopping, the one answer the reader's own Stop gets; and a
 * task taken while its Mate was on another, its brief still queued behind that turn
 * (`briefQueued`), says Next, quietly: the Board stands it In progress, but its Mate has not
 * started it.
 */
export function laneState(
  lane: Lane,
  status: TaskStatus,
  briefQueued: boolean,
  standing?: TaskChangeStanding,
): { readonly words: string; readonly tone: TaskTone } {
  if (lane === "done" || status === "stopping" || status === "review")
    return { words: taskStatusWords(status, standing), tone: taskStatusTone(status) };
  if (lane === "progress" && briefQueued) return { words: NEXT_WORDS, tone: "quiet" };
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
      glyph: need.ended === "stopped" ? "stopped" : need.ended === "failed" ? "failed" : "closed",
    };
  return { kind: "glyph", glyph: "queued" };
}

/**
 * One part of a row's line under its title, said one after another with " · " between them; a part
 * that carries a state that needs the reader wears its ink.
 */
export interface LinePart {
  readonly text: string;
  readonly tone?: "attention" | "failed" | undefined;
  /** It names a taken task's crew (`BoardRow.crew`), which a reader its Mate opens for presses. */
  readonly crew?: true | undefined;
}

const parts = (...said: ReadonlyArray<string | null | undefined>): Array<LinePart> =>
  said.flatMap((text) => (text === null || text === undefined || text === "" ? [] : [{ text }]));

/** "Taken by you" says "you"; a line that starts with it says "You". */
const capital = (said: string): string => said.charAt(0).toUpperCase() + said.slice(1);

/** "2nd", "3rd", "11th", "21st". */
function ordinal(place: number): string {
  const tens = place % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][place % 10] ?? "th");
  return `${String(place)}${suffix}`;
}

/** Where a queued task stands in line: next, else its place. */
const inLine = (place: number): string =>
  place === 1 ? "Next in line" : `${ordinal(place)} in line`;

/** Where a queued task came from: who put it on the Board, else its source ("from acme/web#31"). */
function fromWords(origin: BoardOrigin): string | null {
  if (origin.putBy !== null) return `put on the Board by ${origin.putBy}`;
  return origin.words === "" ? null : `from ${origin.words}`;
}

/** A cost worth saying: a pool Mate's report, never "—". */
const spent = (cost: string): string | null => (cost === "" || cost === "—" ? null : cost);

/**
 * Who a row names first: the person who took it ("You" for the reader), else the pool Mate that
 * has it (`mate`, its face's name), else what HQ named it.
 */
function rowWho(row: BoardRow, mate: string | null): string | null {
  if (row.holder?.kind === "person") return capital(row.holder.name);
  return mate ?? row.holder?.name ?? null;
}

/** A task can carry several changes. Its row shows trouble or work underway before success. */
function taskStage(row: BoardRow, stages: BoardStages | undefined) {
  const linked = row.changeKeys?.map((key) => stages?.get(key)?.build?.kind) ?? [];
  if (linked.includes("failed")) return "failed";
  if (linked.includes("building")) return "building";
  if (linked.includes("waiting")) return "waiting";
  if (row.onStage === true || (linked.length > 0 && linked.every((state) => state === "live")))
    return "live";
  return undefined;
}

function stageLine(stage: ChangeStageState["kind"]): LinePart {
  return {
    text: BUILD_SUMMARY_WORDS.stage[stage],
    ...(stage === "failed" ? { tone: "attention" } : {}),
  };
}

/**
 * The line under a task's title, by the lane it stands in. Where it matters, one thing in place of
 * the rest: the reader's write under way or refused, a need that broke, what its Mate asks. Else
 * who and where it stands: a pool Mate on it and what it spent so far, or who took it into which
 * Mate; its place in line and where it came from, or what it waits for; who, its change and — on
 * a merged row — where it stands on Stage; how it ended. The lane's heading says the rest.
 */
export function rowLine(
  row: BoardRow,
  press: RowPress,
  /** The name of the Mate that has it (its face's). */
  mate: string | null,
  stages?: BoardStages,
): ReadonlyArray<LinePart> {
  if (press.kind === "refused") return [{ text: press.words, tone: "failed" }];
  if (press.kind === "working") return parts(press.words ?? "…");
  if (row.broken.length > 0) return [{ text: brokenWords(row.broken), tone: "attention" }];
  const who = rowWho(row, mate);
  const change = row.change?.said ?? null;
  switch (row.lane) {
    case "waiting": {
      const asker = mate ?? "Its Mate";
      const whom = row.asks === null || row.asks === "you" ? "" : ` ${row.asks}`;
      return parts(
        row.question === null
          ? `${asker} asks ${row.asks ?? "you"}`
          : `${asker} asks${whom}: ${row.question}`,
      );
    }
    case "progress": {
      if (row.status === "review")
        return parts(who, change, taskStatusWords(row.status, row.linkedStanding));
      if (row.holder?.kind === "person") {
        // Its crew's word stands where its Mate's name stood: the row moves no more than its words.
        if (row.crew !== null)
          return [...parts(`Taken by ${row.holder.name}`), { text: row.crew.words, crew: true }];
        const into = row.holder.mate;
        return parts(
          `Taken by ${row.holder.name}`,
          into === null ? null : row.briefQueued ? `${into} starts it next` : into,
        );
      }
      const name = who ?? "Its Mate";
      const doing =
        row.status === "starting"
          ? `${name} is starting`
          : row.status === "stopping"
            ? `${name} is stopping`
            : `${name} is on it`;
      const cost = spent(row.cost);
      return parts(doing, cost === null ? null : `${cost} so far`);
    }
    case "queued": {
      if (row.status === "held") {
        const waiting = row.needs.filter((need) => need.state === "waiting");
        const [first] = waiting;
        return parts(
          first === undefined
            ? TASK_STATUS_WORDS.held
            : `After ${quoted(first.title)}${waiting.length > 1 ? ` and ${String(waiting.length - 1)} more` : ""}`,
        );
      }
      // In no line (no automated Mate takes the Board's tasks), where it came from leads the line.
      const from = fromWords(row.origin);
      return row.position === null
        ? parts(from === null ? null : capital(from))
        : parts(inLine(row.position), from);
    }
    case "review":
    case "live":
      return parts(who, change);
    case "main":
    case "final": {
      const stage = taskStage(row, stages);
      return stage === undefined ? parts(who, change) : [...parts(who, change), stageLine(stage)];
    }
    case "done":
      if (row.status === "failed")
        return [
          ...parts(who),
          {
            text: row.why === null ? TASK_STATUS_WORDS.failed : `Failed: ${row.why}`,
            tone: "failed",
          },
        ];
      if (row.status === "stopped")
        return parts(who, row.why === null ? TASK_STATUS_WORDS.stopped : `Stopped: ${row.why}`);
      if (row.status === "done") return parts(who, spent(row.cost));
      // Closed unmerged, or merged with nothing more said of production: its change and how.
      if (row.status === "merged") {
        const stage = taskStage(row, stages);
        if (stage !== undefined) return [...parts(who, change), stageLine(stage)];
      }
      return parts(who, change, taskStatusWords(row.status, row.linkedStanding));
  }
}

/** The line under a change's title: who, its number, its status and any separate next move. */
export function changeLine(
  change: BoardChangeRow,
  status = change.status,
): ReadonlyArray<LinePart> {
  const ongoing = status.kind === "building" || status.kind === "waiting";
  const tone = status.kind === "failed" ? "failed" : change.stuck ? "attention" : undefined;
  return [
    ...parts(
      change.who,
      change.numberLabel,
      status.place === undefined ? undefined : CHANGE_PLACE_WORDS[status.place],
    ),
    { text: status.short, ...(tone === undefined ? {} : { tone }) },
    ...parts(ongoing ? undefined : change.move, ongoing ? undefined : change.next),
  ];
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
} as const;

/** A press the reader makes on a task. */
export type TaskVerb = "open" | "drop" | "take" | "review" | "done" | "answer";

/**
 * What the reader may do with a task, as its row and its panel offer it: the one press that is
 * their next act (`primary`, the row's only press) — open a Take whose conversation did not open,
 * drop a need that broke, Take, Review its change, Mark done, Answer its Mate — and beside it in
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
      conversation: row.route !== null,
    };
  const answersHere = row.answeredHere && row.question !== null && offer.answer;
  const primary: TaskVerb | null = stranded
    ? "open"
    : offer.dropNeed && row.broken.length > 0
      ? "drop"
      : offer.takeInto.length > 0
        ? "take"
        : row.status === "review" && row.change !== null
          ? "review"
          : offer.done
            ? "done"
            : answersHere ||
                (row.lane === "waiting" && row.broken.length === 0 && row.route !== null)
              ? "answer"
              : null;
  return {
    primary,
    release: offer.release,
    done: offer.done && primary !== "done",
    stop: offer.stop && row.status !== "stopping",
    // Answer opens its conversation already where its Mate is answered there.
    conversation: row.route !== null && !(primary === "answer" && !answersHere),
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
 * height when the read lands: In progress and Waiting, a row per Mate on a live task (asking or
 * not), and per task its people took; Queued, its waiting tasks; the merged lane, the tasks
 * navigation says merged, and Done, the others it says ended, each up to what it shows. Ready to
 * merge and Live are not predicted (where a merged change stands in production
 * is HQ's positions answer).
 */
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
    queued: Math.max(0, waiting),
    progress: live.length - asking + taken,
    waiting: asking,
    review: 0,
    main: Math.min(RECENT_SHOWN, merged),
    live: 0,
    final: 0,
    done: Math.min(RECENT_SHOWN, known.length - live.length - merged),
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
    input.action?.kind === "working" && input.action.verb === "task-edit"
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
