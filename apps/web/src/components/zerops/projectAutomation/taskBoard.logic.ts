import { WORK_EMPTY_WORDS, works, type LiveVersion } from "@t3tools/client-runtime/zerops";
import {
  heldMoveStanding,
  workPhase,
  workWordWithoutTurn,
  FAILED_WORD,
  NOT_LIVE_WORD,
  showsWorkNumber,
  STOPPED_WORD,
  WORK_CARD_WORDS,
  WORK_ENDED_WORD,
  WORK_PHASE,
  LANE_WORDS,
  WORK_PHASE_WORDS,
  unreadTasksWords,
  type WorkStop,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { ASK_CHANGED_WORDS } from "@t3tools/client-runtime/zerops/hq";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { taskInHand, taskWorkStep } from "@t3tools/client-runtime/zerops/work/taskWork";
import {
  sameHold,
  heldRepositoryOf,
  sharedHold,
  type SharedHold,
} from "@t3tools/client-runtime/zerops/work/workStep";
/**
 * An application's Board groups tasks and changes by phase, with Backlog before work starts
 * and Done or Stopped for tasks that ended. A row says what needs attention in its phase,
 * alongside its change number. The Board's head shows its automated Mates' faces and the
 * organization's spend this month against its budget as a meter (`monthSpend`).
 */
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/hostedApp";
import { changeRoutePath, type HqChange } from "@t3tools/shared/hqChanges";
import {
  nextOnItsMate,
  taskSays,
  type HqAppTask,
  type HqTaskResponse,
  type HqEditTaskRequest,
  type HqTaskProgress,
} from "@t3tools/shared/hqIntake";
import type { Says } from "@t3tools/shared/says";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { listWords } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";
import type { TaskAnswer } from "~/zerops/waiting.logic";
import type { HqNavigationMateTask } from "@t3tools/shared/hqStream";
import { changeWorkKey } from "@t3tools/shared/hqWork";
import { CHANGE_PRESS_WORDS } from "@t3tools/client-runtime/zerops/work/changePress";
import type { WORK_ASK_PRESSES } from "@t3tools/client-runtime/zerops/work/workStep";
import type {
  BoardTaskOffer,
  ReleaseStanding,
  TaskSourceWrite,
  TaskWriteAction,
} from "@t3tools/client-runtime/data";
import { workHasRelease, workLiveSince } from "@t3tools/client-runtime/data";
import { changeNumberLabel } from "@t3tools/client-runtime/zerops/standingTable";
import type { BoardSource, ConversationSource, MateTaskSource } from "@t3tools/contracts";

import { pullRequestName } from "~/zerops/automatedMate.logic";
import { putBackRequest } from "~/zerops/composerTask";
import {
  stageWorkStatus,
  type ChangeStatus,
  type WorkState,
  type ChangePlacement,
} from "@t3tools/client-runtime/zerops";
import {
  releasedStatus,
  responseRecipient,
  taskStatusWords,
  taskWorkChange,
  workedWords,
  type TaskStatus,
} from "~/zerops/taskStatus";
import { recordStatus } from "@t3tools/client-runtime/zerops/work/taskWork";

import { lineChangeKey } from "../system/ChangeRow.logic";
import { withWorkBuilds } from "@t3tools/client-runtime/zerops/work/workStep";
import type { BoardChangeOverview, BoardChangeRow, WorkRows } from "./boardChanges.logic";
import type { BoardView } from "./boardView";
import type { GitLink } from "~/components/zerops/gitBrowser/GitBrowserLink";
import type { RowPress } from "./projectAutomation.logic";
import { pullRequestLink, type SheetFacts, type TaskLife } from "../board/taskLife.logic";
import { quoted, type WaitsOn } from "@t3tools/client-runtime/zerops/work/taskStanding";

/** A Work ask HQ makes of the reader, by the press that answers it. */
type WorkAskKind = keyof typeof WORK_ASK_PRESSES;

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

/** Backlog, the change phases, then the two outcomes for tasks that ended. */
export const LANES: ReadonlyArray<{ readonly id: Lane; readonly name: string }> = [
  { id: "queued", name: LANE_WORDS[0] },
  { id: "progress", name: LANE_WORDS[1] },
  { id: "review", name: LANE_WORDS[2] },
  { id: "merged", name: LANE_WORDS[3] },
  { id: "live", name: LANE_WORDS[4] },
  { id: "done", name: WORK_ENDED_WORD },
  { id: "stopped", name: STOPPED_WORD },
];

/**
 * The repositories each change row names beside its title, by its key, where another row on the
 * Board bears the same title: two changes titled alike read apart by where they change code. None
 * for a title the Board holds once.
 */
export function sharedTitleParts(
  items: ReadonlyArray<
    | { readonly kind: "task"; readonly key: string; readonly row: { readonly title: string } }
    | {
        readonly kind: "change";
        readonly key: string;
        readonly change: {
          readonly title: string;
          readonly pull: { readonly repos: ReadonlyArray<{ readonly repo: string }> };
        };
      }
  >,
): ReadonlyMap<string, string> {
  const titleOf = (item: (typeof items)[number]) =>
    item.kind === "task" ? item.row.title : item.change.title;
  const count = new Map<string, number>();
  for (const item of items) count.set(titleOf(item), (count.get(titleOf(item)) ?? 0) + 1);
  const parts = new Map<string, string>();
  for (const item of items) {
    if (item.kind !== "change" || (count.get(titleOf(item)) ?? 0) < 2) continue;
    const repos = item.change.pull.repos.map(({ repo }) => repo);
    if (repos.length > 0) parts.set(item.key, listWords(repos));
  }
  return parts;
}

/** A lane of ended tasks, which shows its latest few until the rest are asked for (`Board.shown`). */
const isEndedLane = (lane: Lane): boolean =>
  lane === "merged" || lane === "live" || lane === "done" || lane === "stopped";

/**
 * The Board's lane of each lane HQ files a task in (`task.lane`), and the Work state it stands for:
 * an open lane's own, an outcome lane's `ended`.
 */
const TASK_LANE = {
  notStarted: ["queued", "notStarted"],
  making: ["progress", "making"],
  checked: ["review", "checked"],
  merged: ["merged", "merged"],
  live: ["live", "live"],
  done: ["done", "ended"],
  stopped: ["stopped", "ended"],
} as const;

/** Who has a task: a Mate of the pool, or a person and their own Mate. */
type BoardHolder =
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
interface BoardEvent {
  readonly kind:
    | "put"
    | "taken"
    | "released"
    | "handed"
    | "asked"
    | "answered"
    | "ready"
    | "edited"
    | "ended";
  readonly words: string;
  /** "4m ago", "2d ago". */
  readonly at: string;
}

export interface BoardRow {
  readonly id: string;
  readonly lane: Lane;
  /** The Work section HQ stands it in: where its line is lit (`workLine`). */
  readonly work: WorkState;
  /** Whether its work can reach Production, as HQ says of its Work (`task.work`): its Live stop. */
  readonly reach?: { readonly production: boolean } | undefined;
  readonly status: TaskStatus;
  readonly linkedStanding?: WorkState | undefined;
  readonly title: string;
  readonly origin: BoardOrigin;
  readonly holder: BoardHolder | null;
  /** Its place in the queue while queued. */
  readonly position: number | null;
  /**
   * Whom its Mate asks while it waits on a person: "you", or the person who put it; "you" too where
   * HQ asks the reader, who took it, to mark it done (`answered`).
   */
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
  /**
   * How long its Mate's runs worked on it, as its Mate reported to HQ: its Draft's build, which its
   * change's sheet says beside Worked; absent where none was reported.
   */
  readonly workedMs?: number | undefined;
  readonly cost: string;
  /** Its conversation in Mate, as an in-app path; `null` while none. */
  readonly route: string | null;
  /** The conversation of the person's Mate it was taken into, where the reader's page holds it. */
  readonly conversationId?: string | undefined;
  /**
   * A task a person took whose brief still waits in their Mate's conversation behind the turn under
   * way, as HQ says it (`nextOnItsMate`), where the menu does not draw its Mate free. Its row says
   * Up next.
   */
  readonly briefQueued: boolean;
  /** HQ says why the task waits in line or why its Mate has not begun it. */
  readonly stands?: Says | undefined;
  readonly atWork: boolean;
  /**
   * Its Mate replied without a change and HQ asks the reader, who took it, to mark it done
   * (`mark-done` on its Work): its row says Replied.
   */
  readonly answered: boolean;
  /** HQ's identities of the task's linked changes, including where its door links to GitHub. */
  readonly changeKeys?: ReadonlyArray<string> | undefined;
  /**
   * The landed release HQ's Work on the task says brought it live (`workLiveSince`); absent where
   * HQ attributes it to none.
   */
  readonly liveSince?: string | undefined;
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
    readonly work?: { readonly number: number; readonly appId?: string } | undefined;
  } | null;
  /** Its change's pull request on GitHub, where GitHub mirrors it ("PR #386"); `null`: none. */
  readonly pullRequest: SheetFacts["pullRequest"];
  /** Why it failed or stopped, as its Mate or the person who stopped it said; `null`: not said. */
  readonly why: string | null;
  /** What its Mate asks, while it waits on a person's answer; `null`: it asks nothing. */
  readonly question: string | null;
  /**
   * Where the reader answers it here: HQ asks them, or the task has no putter and they may help
   * (`response`).
   */
  readonly answer?: TaskAnswer | undefined;
  /** What a webhook's or a schedule's task waits for, whoever it is asked of. */
  readonly response?: BoardResponse | undefined;
  /** What is repaired before a Try again on it can succeed (`HqAppTask.repair`). */
  readonly repair?: BoardRepair | undefined;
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
  readonly need?: WorkAskKind | undefined;
  /** Its brief, as its Mate gets it; `null` where HQ answered none. */
  readonly brief: string | null;
  /** HQ's mark of its title and brief until it is taken (`HqAppTask.wordsMark`). */
  readonly wordsMark?: string | undefined;
  /** What its Mate said it did once it was done, for everyone; `null`: it said nothing, or not yet. */
  readonly result: string | null;
  /** That its Mate could not take the latest message, and that message; absent: it took it. */
  readonly refused?: { readonly words: string; readonly text: string | null } | undefined;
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

export interface Board {
  /** Each lane's rows: Queued by place, Done the latest first (the board shows the first few). */
  readonly lanes: Readonly<Record<Lane, ReadonlyArray<BoardRow>>>;
  /**
   * How many rows each ended lane shows until the rest are asked for: Merged and Live, the tasks
   * that merged this week (`LIVE_SHOWN_MS`); Done, its latest few (`RECENT_SHOWN`).
   */
  readonly shown: Readonly<Record<"merged" | "live" | "done" | "stopped", number>>;
}

/** A cost as the board says it, in spend's money words (`formatUsd`); "—" where its Mate reported none or HQ sent none. */
export function costWords(usd: number | null | undefined): string {
  return usd == null ? "—" : formatUsd(usd);
}

/** Where a task's link opens inside Mate: its path, where it was made for Mate's own address. */
function taskRoute(link: string | null): string | null {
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
  row: Pick<BoardRow, "change" | "lane" | "status" | "answer">,
): { readonly number: number } | undefined =>
  row.lane === "stopped" ||
  row.lane === "done" ||
  row.status === "failed" ||
  // The reader answers its Mate's question on the task's own sheet, also once a Draft exists.
  (row.status === "waiting" && row.answer !== undefined)
    ? undefined
    : row.change?.work;

/**
 * A task's work, as the Board links it: its change in Mate (`taskWorkChange`), else its pull
 * request on GitHub where it has nothing else. A pull request HQ names beside a change is that
 * change's on GitHub (`pullRequestLink`), never its work.
 */
function changeLink(task: HqAppTask, context: BoardContext): BoardRow["change"] {
  const change = taskWorkChange(task);
  if (change === null) {
    if (task.pullRequest === null) return null;
    const label = pullRequestName(task.pullRequest);
    return { label, said: label, href: task.pullRequest.url, external: true };
  }
  const key = lineChangeKey({ number: change });
  return {
    label: context.changeLabels?.get(key) ?? changeNumberLabel(change, undefined),
    said: `#${String(change)}`,
    href: changeRoutePath(context.appId ?? "", change),
    external: false,
    work: { number: change, ...(context.appId === undefined ? {} : { appId: context.appId }) },
  };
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

/** What a task without a putter waits for. */
export interface BoardResponse {
  readonly kind: "answer" | "retry";
  /** Who can give it, to a reader it is not asked of ("Waits for an Owner or Admin."). */
  readonly asked?: string | undefined;
  /** Whether the reader may give it, asked or not. */
  readonly may: boolean;
}

/** What is repaired on the project's Automation page before a failed task can be tried again. */
export interface BoardRepair {
  readonly kind: "key" | "limit";
  /** Who repairs it, to a reader who cannot; absent: the reader can. */
  readonly asked?: string | undefined;
}

/** The press that leads to a repair, and who makes it where the reader cannot. */
export const REPAIR_WORDS = {
  key: {
    press: "Replace API key",
    asked: "An Owner or Admin replaces the key on the project’s Automation page.",
  },
  limit: {
    press: "Raise the limit",
    asked: "An Owner or Admin raises the limit on the project’s Automation page.",
  },
} as const;

/** What the Board reads besides HQ's tasks: the names it says and what HQ's navigation says now. */
export interface BoardContext {
  readonly appId?: string;
  /** What navigation says of the tasks the pool is on now, by id. */
  readonly live?: ReadonlyMap<string, HqNavigationMateTask>;
  /** Numbered labels from HQ's standing, keyed by `lineChangeKey`. */
  readonly changeLabels?: ReadonlyMap<string, string>;
  /**
   * Where a merged task's change stands in production (`useReleaseStanding`); `undefined`, or
   * none given: merged, claiming nothing about production.
   */
  readonly released?: (task: HqAppTask) => ReleaseStanding | undefined;
  /** Whether every change of a merged task runs on the stage (`useStageStanding`). */
  readonly onStage?: (task: HqAppTask) => boolean;
  /** The reader's Zerops user id: a task they put or took says "you". */
  /**
   * An automated Mate takes the Board's queued tasks in their order: a queued row says its place
   * in line. `false`: none does, there is no line, and a queued task waits for someone to take it.
   */
  readonly inLine?: boolean;
  readonly viewerId?: string | undefined;
  readonly answers?: ReadonlyMap<string, TaskAnswer> | undefined;
  /** Whether the reader may put a task on the application (`BoardOffers.put`), so may help one. */
  readonly puts?: boolean | undefined;
  /** Whether the reader is an Owner or Admin, who sets the keys and limits of automated Mates. */
  readonly repairs?: boolean | undefined;
  readonly waitingTasks?: ReadonlySet<string> | undefined;
  /** HQ's Work asks of the reader, by Work key: a task's is its own Work's key's. */
  readonly asks?: ReadonlyMap<string, { readonly kind: WorkAskKind }> | undefined;
  /** What every surface calls a person, by their Zerops user id. */
  readonly personName?: (userId: string) => string | undefined;
  /** The reader's whole name, as HQ keeps it of who wrote a message. */
  readonly viewerName?: string | undefined;
  /** A Mate the reader's list holds, by its project: its name; `undefined` where it holds none. */
  readonly mateName?: (projectId: string) => string | undefined;
  /** Whether a Mate works now, as the menu draws its face: a person's Mate at work on its task. */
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

/**
 * Why a task ended, as its row says it: a person's stop by who pressed it, "You" for the reader (HQ's
 * own sentence names them for the place the task came from); otherwise HQ's reason.
 */
function endWords(task: HqAppTask, context: BoardContext): string | null {
  const by = task.state === "stopped" ? task.stoppedBy : null;
  if (by == null) return task.detail;
  const who = personWords(by, context);
  const said = `${who.charAt(0).toUpperCase()}${who.slice(1)}`;
  return task.stoppedFor == null ? `${said} stopped it.` : `${said} put a new task in its place.`;
}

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
function originOf(task: HqAppTask, context: BoardContext): BoardOrigin {
  const source = task.source;
  if (source?.kind !== "conversation" && source?.kind !== "board") {
    // Who asked, where the source names them (a Discord asker an approver judges).
    const author = source !== undefined && "author" in source ? source.author : null;
    return {
      kind: source?.kind ?? null,
      words: task.label,
      putBy: null,
      putter: null,
      chat: null,
      full: author === null ? task.label : `${task.label}, asked by ${author}`,
      url: task.url,
      conversation: null,
    };
  }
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

/** What its Mate could not take, as HQ says it to its author; to anyone else, whose message it was. */
function refusedOf(task: HqAppTask, words: string, context: BoardContext): BoardRow["refused"] {
  const { text = null, author = null } = task.refusedMessage ?? {};
  return author === null || author === context.viewerName
    ? { words, text }
    : { words: `${task.mate?.name || "The Mate"} couldn't take ${author}'s message.`, text };
}

/** Whom a response waits for: a failed task says it only to a reader who cannot try it again. */
function askedWords(
  response: HqTaskResponse | undefined,
  may: boolean,
  context: BoardContext,
): string | undefined {
  const who = responseRecipient(response, context.personName);
  if (who === undefined || response === undefined) return undefined;
  if (response.kind === "answer") return `Waits for ${who.replace(/,$/, "")}.`;
  return may ? undefined : `${who.charAt(0).toUpperCase()}${who.slice(1)} can try again.`;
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
  const live = context.live ?? new Map<string, HqNavigationMateTask>();
  const byId = new Map(tasks.map((task) => [task.id, task] as const));
  const waiters = waitersOf(tasks, byId);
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
        ? task.work.state === "checked" || task.work.state === "making"
          ? task.work.state
          : undefined
        : undefined;
    const needs = needsOf(task, byId);
    const broken = status === "held" ? needs.filter((need) => need.state === "broken") : [];
    // A held task whose need broke waits on a person: drop that need, or stop the task.
    const holder = holderOf(task, context);
    const change = changeLink(task, context);
    // Up next only behind a turn under way: a Mate the menu draws free starts its brief at once,
    // however long HQ takes to hear the start. HQ's own word that it has not begun is no guess.
    const free =
      holder?.kind === "person" &&
      context.working !== undefined &&
      !context.working(holder.projectId);
    // Navigation's newer stop or question outruns the words HQ gave with the older record.
    const newer = (status === "stopping" || status === "waiting") && status !== recordStatus(task);
    const stands = newer ? undefined : taskSays(task);
    const briefQueued = nextOnItsMate(task) && (stands !== undefined || !free);
    const atWork =
      holder?.kind === "pool"
        ? status === "working"
        : holder?.kind === "person" &&
          context.working?.(holder.projectId) === true &&
          inHandOf(holder.projectId) === task.id;
    // Its Mate replied without a change: HQ asks its taker, the reader, to mark it done.
    const answered = task.work.ask?.kind === "mark-done";
    // HQ files the task in its lane; its phase is the Work state that lane stands for.
    const [lane, work] = TASK_LANE[task.lane];
    const step = taskWorkStep(
      status,
      { ...task.work, state: work },
      (holder?.kind === "person" ? holder.mate : holder?.name) ?? undefined,
    );
    const waits = context.waitingTasks?.has(task.id) ?? step.waits;
    // HQ's ask of the task's own Work: its change's once a Draft of it exists.
    const need = context.asks?.get(task.work.key)?.kind;
    const { response } = task;
    const repair =
      status === "failed" && (task.repair === "key" || task.repair === "limit")
        ? task.repair
        : undefined;
    const may = context.puts === true;
    const mine =
      waits ||
      need === response?.kind ||
      (response?.maker !== undefined && response.maker === context.viewerId);
    const asked = mine ? undefined : askedWords(response, may, context);
    const asksMe = context.answers?.get(task.id);
    // The question shown is this read's, so its answer names this read's mark. What waits on the
    // reader under another mark is another question: its words, or its ask, are still to come.
    const later = asksMe?.basis !== undefined && asksMe.basis !== task.basis;
    const answer =
      (asksMe && !later ? { ...asksMe, basis: task.basis } : undefined) ??
      (may && !later && response?.kind === "answer" && context.appId !== undefined
        ? { appId: context.appId, taskId: task.id, at: response.since, basis: task.basis }
        : undefined);
    const changeKeys = (
      task.change === null ? (task.changes ?? []) : [task.change.number, ...(task.changes ?? [])]
    ).map((number) => lineChangeKey({ number }));
    const liveSince = workLiveSince(task);
    const workedMs = now?.workedMs ?? task.workedMs;
    const time =
      lane === "queued"
        ? (agoWords(task.createdAt, nowMs, { style: "bare" }) ?? "—")
        : isEndedLane(lane)
          ? (agoWords(task.endedAt, nowMs, { style: "compact" }) ?? "—")
          : // How long its holder has had it, on the history's clock: since a person took it, or
            // since HQ handed it to a pool Mate.
            (agoWords(holder?.kind === "person" ? task.takenAt : task.startedAt, nowMs, {
              style: "bare",
            }) ?? "—");
    const age = isEndedLane(lane)
      ? (agoWords(task.endedAt, nowMs, { style: "bare" }) ?? "—")
      : time;
    const holderName = holder?.kind === "person" ? holder.mate : (holder?.name ?? null);
    const carried = context.takenConversation?.(task.id);
    lanes[lane].push({
      id: task.id,
      lane,
      work,
      ...(task.work.reach === undefined ? {} : { reach: task.work.reach }),
      status,
      ...(linkedStanding === undefined ? {} : { linkedStanding }),
      title: task.title,
      origin: originOf(task, context),
      holder,
      position:
        lane === "queued" && status === "queued"
          ? (task.position ?? (context.inLine === true ? lanes.queued.length + 1 : null))
          : null,
      asks: waits || answered ? "you" : null,
      who: whoWords(holderName, time),
      time: time === "—" ? "" : time,
      age: age === "—" ? "" : age,
      endedAt: task.endedAt ?? undefined,
      // A pool Mate's own count of the minutes it worked, which its panel says as such.
      worked: holder?.kind === "pool" && workedMs != null ? workedWords(workedMs) : null,
      ...(workedMs == null ? {} : { workedMs }),
      // Nothing spent while queued; a person's own Mate spends their subscription, never the
      // organization's budget.
      cost:
        lane === "queued" || holder?.kind === "person"
          ? ""
          : costWords(now === undefined ? task.spentUsd : now.spentUsd),
      route: taskConversationRoute(task, carried),
      ...(carried === undefined ? {} : { conversationId: carried.conversationId }),
      briefQueued,
      ...(stands === undefined ? {} : { stands }),
      atWork,
      answered,
      change,
      pullRequest: pullRequestLink(task.pullRequest),
      ...(changeKeys.length === 0 ? {} : { changeKeys }),
      ...(liveSince === null ? {} : { liveSince }),
      ...(status === "unreleased" && context.onStage?.(task) === true ? { onStage: true } : {}),
      why:
        status === "failed" || status === "stopped" || status === "closed" || status === "done"
          ? endWords(task, context)
          : null,
      // A task whose need broke asks nothing: it waits on its putter to drop the need or stop it.
      question: status === "waiting" ? task.detail : null,
      answer,
      ...(response === undefined
        ? {}
        : { response: { kind: response.kind, may, ...(asked === undefined ? {} : { asked }) } }),
      ...(repair === undefined
        ? {}
        : {
            repair: {
              kind: repair,
              ...(context.repairs === true ? {} : { asked: REPAIR_WORDS[repair].asked }),
            },
          }),
      ...(need === undefined ? {} : { need }),
      needs,
      broken,
      waiters: waiters.get(task.id) ?? [],
      brief: task.brief ?? null,
      ...(task.wordsMark === undefined ? {} : { wordsMark: task.wordsMark }),
      result: task.result ?? null,
      ...(task.messageRefusal === undefined
        ? {}
        : { refused: refusedOf(task, task.messageRefusal, context) }),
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
  /** The Board says what it waits for (`boardHold`): its row keeps its mark, not the words. */
  readonly heldOnBoard?: true;
  /**
   * Merged, and HQ's Work stands it in no release (not carried, or it reaches no production):
   * listed, and its row says so. Production outside Mate or in another organization has no release
   * at all, and the row says nothing of one.
   */
  readonly outsideRelease?: true;
}

/**
 * The ask of HQ's a change's row answers with its own press, the reader's: Let its Mate try again
 * on a failed task's `retry`, Ask its Mate to fix it on a merged change's `fix` (its Stage or
 * release build failed). Every other move is pressed in the change's review, which the row opens.
 */
export function changeRowAsk(
  item: Pick<BoardChangeItem, "change" | "task" | "work">,
): "retry" | "fix" | null {
  const { need } = item.change;
  if (need === "retry" && item.task?.status === "failed") return "retry";
  if (need === "fix" && item.work === "merged") return "fix";
  return null;
}

/**
 * A row waits on someone: a change whose ask is the reader's, or a task that asks, is held, or
 * that its Mate answered, whose Mark done waits on its taker.
 */
const waitsOnSomeone = (item: BoardItem): boolean =>
  item.kind === "change"
    ? item.change.button !== undefined && item.change.need !== undefined
    : item.row.question !== null || item.row.broken.length > 0 || item.row.answered;

/** The hold a change's row waits for, where its ask's one press frees every change it holds. */
const holdOf = (item: BoardItem): SharedHold | undefined => {
  if (item.kind !== "change" || !waitsOnSomeone(item) || item.change.need === undefined)
    return undefined;
  const repo = heldRepositoryOf(item.change.pull);
  return repo === undefined ? undefined : sharedHold(item.change.need, repo);
};

/**
 * The hold the Board says once (`SharedHold`): where two or more of its changes wait for the one
 * press that frees them all, in one repository, whatever lane each stands in and whatever else
 * waits beside them. The Board says the cause and the press over its lanes, so it stands over
 * every lane its rows are in; its rows keep their mark and drop the words. A change that waits
 * alone for it, or for anything else, says its own.
 */
export function boardHold(items: ReadonlyArray<BoardItem>): SharedHold | undefined {
  const holds = items.flatMap((item) => holdOf(item) ?? []);
  return holds.find((hold, index) => holds.findIndex((other) => sameHold(other, hold)) !== index);
}

export type BoardStages = ReadonlyMap<string, ChangeStatus>;

/**
 * Stage standing by change, shared by task-backed and standalone rows, with the Stage build each
 * change's `app-work` row records (`withWorkBuilds`).
 */
export function boardStagesOf(
  changes: ReadonlyArray<HqChange> | undefined,
  placement: ChangePlacement,
  workRows?: WorkRows,
): BoardStages {
  const stages = new Map<string, ChangeStatus>();
  for (const change of changes ?? []) {
    const work = withWorkBuilds(change.work, workRows?.get(changeWorkKey(change.number)));
    const status = stageWorkStatus({ ...change, work }, placement);
    if (status === undefined) continue;
    const key = lineChangeKey({ number: change.number });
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
 * one row, the task leaving the lane it stood in. Drafts lead Drafts and accepted changes lead
 * Pull requests; what waits on the reader stands in its stop's lane like any other. An ended lane
 * shows its latest few (`Board.shown`), the rest (`rest`) once the reader opens it (`opened`);
 * Merged and Live show the ones that merged this week, never fewer than their latest few. No lane
 * says how many it holds. A dropped change stands in Stopped by when it
 * was dropped, among the tasks that stopped, where no task on the Board carries it: one a task
 * carries is that task's row.
 *
 * Until the Board stands read, its tasks and its changes (`changeRead`), no lane holds a
 * row, so nothing is drawn that the read Board would take back. While its tasks read there is no lane at all: nothing else
 * says how many rows each will hold. Once the tasks are in, each lane stands with its heading and
 * a placeholder for each row it would show from what is in hand, an ended lane no more than its
 * latest few.
 *
 * Live holds every change HQ's Work answers live. With a version picked (`version`), it holds what
 * HQ says that release brought live (`stands.since`), whole: its changes and the tasks they came
 * from; one that brought none the Board lists says so. `brought` counts, by version, the rows Live
 * holds with that version picked, for the picker to show beside each: HQ's counts over all its live
 * work where the Board reads them (`history`). Live work HQ holds that the Board has not read
 * (`history.unread`) counts in its fold's "Show N earlier", which reads it. How the Board stands over all
 * of its reads is one answer beside the lanes (`BoardStanding`).
 */
export function boardLanes(
  read: BoardView["read"],
  changeRead:
    | { readonly state: "reading" | "known"; readonly sections?: BoardChangeOverview | undefined }
    | undefined,
  opened: ReadonlySet<Lane>,
  nowMs = Date.now(),
  stages?: BoardStages,
  version?: PickedVersion,
  failure?: string,
  history?: {
    readonly unread: number | undefined;
    readonly brought?: ReadonlyMap<string, number> | undefined;
  },
  /** A release is offered or on its way: its heading is the one place the Board offers it. */
  releases = false,
) {
  // What a lane holds is decided only once the tasks and the changes have both answered.
  const known = read.state !== "reading" && changeRead?.state !== "reading";
  const lanes = read.state === "known" ? read.board.lanes : undefined;
  const tasks = lanes === undefined ? [] : Object.values(lanes).flat();
  const held = changeRead?.sections;
  const changes = [
    ...(held?.inProgress ?? []).map((row) => ({ row, lane: "progress" as const })),
    ...(held?.inReview ?? []).map((row) => ({ row, lane: "review" as const })),
    ...(held?.merged ?? []).map((row) => ({
      row,
      lane: "merged" as const,
      release: row.release,
    })),
    ...(held?.dropped ?? []).map((row) => ({ row, lane: "stopped" as const })),
  ].map((entry) => ({ ...entry, ...entry.row.pull }));
  // The release HQ's Work says brought each landed change live; `null`: none it attributes.
  const since = new Map(
    (held?.merged ?? []).map(({ pull }) => [lineChangeKey(pull), workLiveSince(pull)]),
  );
  const joined = works({
    tasks,
    changes,
    joins: (task, change) =>
      change.lane !== "stopped" &&
      task.lane !== "stopped" &&
      (task.status !== "failed" ||
        (task.lane === change.lane && task.change?.work?.number === change.number)),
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
  // A dropped change a task on the Board carries is that task's row, wherever the task stands.
  const taskIds = new Set(tasks.map(({ id }) => id));
  const taskChanges = new Set(tasks.flatMap(({ changeKeys }) => changeKeys ?? []));
  const ended = joined.flatMap((work): Array<{ lane: Lane; at: string; item: BoardItem }> => {
    if (work.kind !== "change") return [];
    if (work.change.lane !== "merged" && work.change.lane !== "stopped") return [];
    const { row: change } = work.change;
    const key = lineChangeKey(change.pull);
    if (work.change.lane === "stopped") {
      if (taskIds.has(change.pull.task?.id ?? "") || taskChanges.has(key)) return [];
      return [
        {
          lane: "stopped",
          at: change.pull.closedAt ?? "",
          item: {
            kind: "change",
            key,
            change,
            task: null,
            work: "ended",
            age: agoWords(change.pull.closedAt, nowMs, { style: "bare" }) ?? "—",
          } satisfies BoardChangeItem,
        },
      ];
    }
    const status = releasedStatus("merged", work.change.release) ?? "merged";
    const anyRelease = workHasRelease(work.change.row.pull);
    const outside =
      anyRelease && (work.change.release === "merged" || work.change.release === "final");
    return [
      {
        lane: status === "live" ? "live" : "merged",
        at: change.pull.mergedAt ?? "",
        item: {
          kind: "change",
          key,
          change,
          task: work.task,
          work: status === "live" ? "live" : "merged",
          age: agoWords(change.pull.mergedAt, nowMs, { style: "bare" }) ?? "—",
          stage: status === "live" ? undefined : stages?.get(key),
          ...(outside ? { outsideRelease: true as const } : {}),
        } satisfies BoardChangeItem,
      },
    ];
  });
  const brought = new Map<string, number>();
  const hold = boardHold([...progress, ...review]);
  const heldByIt = (item: BoardItem) => {
    const its = holdOf(item);
    return hold !== undefined && its !== undefined && sameHold(its, hold);
  };
  const listed = LANES.flatMap((lane) => {
    const tasks = taskItems.filter((row) => row.lane === lane.id);
    const landed = ended.filter((change) => change.lane === lane.id);
    const tasksInLane =
      landed.length === 0
        ? tasks.map(taskItem)
        : [...tasks.map((task) => ({ at: task.endedAt ?? "", item: taskItem(task) })), ...landed]
            .sort((left, right) => right.at.localeCompare(left.at))
            .map(({ item }) => item);
    const changes = lane.id === "progress" ? progress : lane.id === "review" ? review : [];
    const picked = lane.id === "live" ? version : undefined;
    const all = [...changes, ...tasksInLane];
    if (lane.id === "live")
      for (const item of all)
        for (const tag of broughtLiveBy(item, since)) brought.set(tag, (brought.get(tag) ?? 0) + 1);
    const items = all.filter(
      (item) => picked === undefined || broughtLiveBy(item, since).has(picked.tag),
    );
    if (!known) {
      const placeholders =
        read.state === "reading"
          ? 0
          : isEndedLane(lane.id)
            ? Math.min(items.length, RECENT_SHOWN)
            : items.length;
      if (placeholders === 0) return [];
      return [
        {
          ...lane,
          items: [],
          rest: [],
          open: false,
          earlier: 0,
          unread: 0,
          placeholders,
          more: false,
        },
      ];
    }
    const rows = items.map((item) =>
      item.kind === "change" && heldByIt(item) ? { ...item, heldOnBoard: true as const } : item,
    );
    // Live work HQ holds that no read here holds yet: it waits behind Live's fold.
    const unread = lane.id === "live" && picked === undefined ? (history?.unread ?? 0) : 0;
    // Commits can come to main without a change: the heading alone then holds their release.
    const bare = lane.id === "merged" && releases;
    if (items.length === 0 && picked === undefined && unread === 0 && !bare) return [];
    const endedRows = [...tasks, ...landed.map(({ at }) => ({ endedAt: at }))];
    // An ended lane holds what ended this week, and never fewer than its latest few: one that ended
    // nothing this week still shows its last, never a heading over a Show more; what it folds is
    // always earlier than the week.
    const week =
      read.state !== "known" || !isEndedLane(lane.id) || picked !== undefined
        ? null
        : countRecent(endedRows, nowMs);
    const fold = week === null ? null : Math.max(week, RECENT_SHOWN);
    const folds = fold !== null && items.length > fold;
    const more = folds || unread > 0;
    return [
      {
        ...lane,
        items: folds ? rows.slice(0, fold) : rows,
        // Past its latest few, the rest, opened in place while the reader asked for them (`open`).
        rest: folds ? rows.slice(fold) : [],
        open: opened.has(lane.id),
        // What "Show N earlier" shows: the rest folded here, and what it reads beyond them.
        earlier: (folds && !opened.has(lane.id) ? items.length - fold : 0) + unread,
        unread,
        placeholders: 0,
        more,
        ...(picked !== undefined && items.length === 0
          ? { note: WORK_EMPTY_WORDS.offBoard(picked.tag) }
          : bare && items.length === 0
            ? { note: WORK_EMPTY_WORDS.noChange }
            : {}),
      },
    ];
  });
  const tasksFailure =
    read.state === "failed"
      ? read.words
      : read.state === "known"
        ? unreadTasksWords(read.unread ?? 0)
        : undefined;
  const failures: ReadonlyArray<BoardReadFailure> = [
    ...(tasksFailure === undefined ? [] : [{ read: "tasks" as const, words: tasksFailure }]),
    ...(failure === undefined ? [] : [{ read: "changes" as const, words: failure }]),
  ];
  return {
    lanes: listed,
    // Said once over the lanes, only once the Board stands read: its rows then hold it.
    ...(known && hold !== undefined ? { hold } : {}),
    brought: history?.brought ?? (brought as ReadonlyMap<string, number>),
    standing: boardStanding(read.state, known, listed.length > 0, failures),
  };
}

/**
 * A read the Board could not take whole, in the words its line says: its tasks' (drawn with the
 * way to read them again) or its changes' (failed, or holding changes this build cannot read).
 */
interface BoardReadFailure {
  readonly read: "tasks" | "changes";
  readonly words: string;
}

/**
 * How the Board stands, the one answer its page draws (`boardLanes`): rows to come while nothing
 * is in hand (`reading`); nothing where HQ withholds its tasks and no change stands on it
 * (`withheld`); that it holds no task yet once everything is read and nothing is on it (`none`);
 * else its lanes under each read that failed or is not whole, as placeholders with no count and
 * no press while a read is still out (`settling`), with their rows once all answered (`read`).
 * What was not read is never "nothing": a failed read always stands as its words.
 */
export type BoardStanding =
  | { readonly kind: "reading" }
  | { readonly kind: "withheld" }
  | { readonly kind: "none" }
  | { readonly kind: "settling"; readonly failures: ReadonlyArray<BoardReadFailure> }
  | { readonly kind: "read"; readonly failures: ReadonlyArray<BoardReadFailure> };

function boardStanding(
  tasks: "reading" | "known" | "failed" | "none",
  known: boolean,
  drawn: boolean,
  failures: ReadonlyArray<BoardReadFailure>,
): BoardStanding {
  if (drawn || failures.length > 0) return { kind: known ? "read" : "settling", failures };
  if (tasks === "none") return { kind: "withheld" };
  return known && tasks === "known" ? { kind: "none" } : { kind: "reading" };
}

/** The version the reader picked over Live (`liveVersions`). */
export interface PickedVersion {
  readonly tag: string;
}

/**
 * The version Live is filtered by: the one the reader picked (`tag`) while Live still offers it;
 * none picked, none, and Live holds every change that is live. Production's own is no default.
 */
export function livePick(
  versions: ReadonlyArray<Pick<LiveVersion, "tag">>,
  tag: string | null,
): PickedVersion | undefined {
  return tag !== null && versions.some((each) => each.tag === tag) ? { tag } : undefined;
}

/** Whether Live's heading offers its versions: where one is listed, or older ones may still be read. */
export const offersLivePick = (
  versions: ReadonlyArray<Pick<LiveVersion, "tag">>,
  versionsMore: boolean,
): boolean => versions.length > 0 || versionsMore;

/**
 * The versions `item` went live with, by HQ's Work answer (`stands.since`): its change's
 * (`since` by `lineChangeKey`), or its task's own Work's and those of its changes the Board lists.
 * A change HQ attributes to no release runs on Production under no version.
 */
function broughtLiveBy(
  item: BoardItem,
  since: ReadonlyMap<string, string | null>,
): ReadonlySet<string> {
  const tags =
    item.kind === "change"
      ? [since.get(item.key)]
      : [item.row.liveSince, ...(item.row.changeKeys ?? []).map((key) => since.get(key))];
  return new Set(tags.filter((tag): tag is string => typeof tag === "string"));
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
 * Mate's); the person whose move a change waits on (`changeRowHolder`); a seat that waits for a role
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

/** Show a linked Work's Stage result, with failure ahead of progress or arrival. */
export function taskStageWords(
  row: Pick<BoardRow, "changeKeys" | "onStage">,
  stages: BoardStages | undefined,
): { readonly words: string; readonly failed: boolean } | null {
  const linked = row.changeKeys?.map((key) => stages?.get(key)) ?? [];
  const failed = linked.find((status) => status?.kind === "failed");
  if (failed !== undefined) return { words: failed.word, failed: true };
  const unknown = linked.find((status) => status?.kind === "not-known");
  if (unknown !== undefined) return { words: unknown.word, failed: false };
  const underway = linked.find(
    (status) => status?.kind === "building" || status?.kind === "waiting",
  );
  if (underway !== undefined) return { words: underway.word, failed: false };
  if (
    row.onStage === true ||
    (linked.length > 0 && linked.every((status) => status?.kind === "arrived"))
  )
    return {
      words: linked[0]?.word ?? NOT_LIVE_WORD,
      failed: false,
    };
  return null;
}

/** Where a row's work stands, in its ink: quiet, or a failure's. Never the act it needs. */
interface RowWord {
  readonly text: string;
  readonly tone: "failed" | "quiet";
  /** A sentence: it wraps where a word would be cut. */
  readonly wraps?: true;
}

/** Another person a row waits on, by their face and the words that name them. */
type RowWaits = { readonly kind: "person"; readonly said: string } & WaitsOn;

/**
 * The phase mark, number and state of a Board row, the reader's mark on its phase mark where HQ
 * asks them, and at its end the colleague it waits on.
 */
export interface RowLook {
  readonly phase: WorkStop | null;
  /**
   * The row waits on the reader — HQ's ask of its Work (`need`), HQ naming them for the change's
   * move, or HQ's waiting list naming the task (`TaskLife.yours`): its phase mark wears their mark.
   */
  readonly asks: boolean;
  readonly waits: RowWaits | null;
  /** Its phase mark's ink: its stop's own, or a failure's, never the wait's. */
  readonly ink: "own" | "failed";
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

/** HQ's ask of the reader on a change, in its card's words for it; none for any other ask. */
function readerMoveStanding(need: BoardChangeRow["need"]): string | undefined {
  switch (need) {
    case "merge":
      return WORK_CARD_WORDS.readyToMerge;
    case "accept":
    case "accept-merge":
      return WORK_CARD_WORDS.readyToAccept;
    default:
      return undefined;
  }
}

/** Parts said one after another on a line's hover, each once, the empty ones left out. */
const saidOnce = (parts: ReadonlyArray<string | null | undefined>): string =>
  parts
    .filter((part): part is string => part != null && part !== "")
    .filter((part, at, all) => all.indexOf(part) === at)
    .join(" · ");

/**
 * A row's look (`RowLook`): a task's from its life (`taskLife`), a change's — a Draft with no task,
 * or the task it carries — from where the change stands. What waits on the reader (`RowLook.asks`)
 * is the reader's mark on its phase mark. Its end is never the act it needs: the colleague it
 * waits on as a mark (where its lead is not already that person), then where its work stands in
 * one quiet word — a change under way by its Work's word, where its lane's heading does not say
 * its hold; a merged one by where Stage stands with it; a dropped one by its word; a task by its
 * card's word where it has one (`TaskLife.standing`). A change led by the person it waits on says
 * where it stands while they hold it (`heldMoveStanding`). A failure says itself in its ink
 * wherever it stands; a press of the reader's under way, its word. Under a lane's heading (`heading`) its word never says that
 * heading's name again: its phase mark and number say it.
 */
export function rowLook(input: {
  readonly item:
    | {
        readonly kind: "task";
        readonly life: TaskLife;
        readonly press: RowPress;
        readonly change?: BoardRow["change"] | undefined;
        /** HQ's ask of the reader on the task's Work (`BoardRow.need`). */
        readonly need?: BoardRow["need"];
      }
    | Pick<
        BoardChangeItem,
        "kind" | "change" | "task" | "work" | "stage" | "heldOnBoard" | "outsideRelease"
      >;
  /** Merged, its changes' Stage build in a line's words (`taskStageWords`); none: not said. */
  readonly stage?: { readonly words: string; readonly failed: boolean } | null | undefined;
  readonly age: string;
  /** The name of the lane heading that stands over the row, on the Board; absent: none does. */
  readonly heading?: string | undefined;
}): RowLook {
  const look = itemLook(input);
  if (look.word === null || look.word.text !== input.heading) return look;
  // Its heading says its word, which the row never says again: a stopped task says why instead
  // (who stopped it), where it is known; a dropped one keeps Dropped, which its heading does not say.
  const { item } = input;
  const why =
    item.kind === "task" && item.life.outcome?.glyph === "stopped"
      ? item.life.outcome.reason
      : null;
  return {
    ...look,
    word: why === null ? null : { text: why.replace(/\.$/u, ""), tone: "quiet" },
  };
}

function itemLook(input: Omit<Parameters<typeof rowLook>[0], "heading">): RowLook {
  const { item } = input;
  if (item.kind === "change") {
    const { change } = item;
    const { holder } = change;
    const status = item.stage ?? change.status;
    const phase = WORK_PHASE[item.work];
    const failedTask = item.task?.status === "failed" ? item.task : null;
    const failed = failedTask !== null || (status.kind !== "not-known" && change.tone === "failed");
    const landed = item.work === "merged" || item.work === "live";
    // A lead that already is the person it waits on says them once: its end draws no face, and
    // says where the work stands while they hold it, never words that name them again.
    const lead = changeLead(item);
    const ledByHolder =
      holder.kind === "person" && lead.kind === "person" && lead.userId === holder.userId;
    // Where it stands: a landed change only by where Stage stands with it, or its failure; a
    // move HQ asks of the reader by the word its sheet's card says it (Ready to merge), as a
    // task's row does.
    const standing =
      failedTask !== null
        ? FAILED_WORD
        : item.outsideRelease === true && item.stage === undefined && !failed
          ? BOARD_ROW_WORDS.outsideRelease
          : item.heldOnBoard === true || (landed && item.stage === undefined && !failed)
            ? null
            : status.display
              ? standingWord(status)
              : failed
                ? capitalized(workWordWithoutTurn(status.word))
                : (readerMoveStanding(change.need) ??
                  (ledByHolder ? heldMoveStanding(change.pull.next?.move) : undefined) ??
                  standingWord(status));
    return {
      phase,
      asks: change.need !== undefined || (holder.kind === "person" && holder.name === "you"),
      waits:
        holder.kind !== "person" || ledByHolder || holder.name === "you"
          ? null
          : {
              kind: "person",
              userId: holder.userId,
              name: holder.name,
              said: WORK_CARD_WORDS.waitsOn(holder.name),
            },
      ink: failed ? "failed" : "own",
      // An ended change (dropped) still wears its number, in no stop's ink.
      number: showsWorkNumber(phase) || phase === null ? change.numberLabel : null,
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
        change.numberLabel,
        failedTask === null ? status.word : FAILED_WORD,
        failedTask?.why,
        status.display?.line,
        input.age,
      ]),
    };
  }
  const { life, press } = item;
  const number =
    (showsWorkNumber(life.phase) || life.phase === null) && item.change?.work !== undefined
      ? item.change.said
      : null;
  const pressWord: RowWord | null =
    press.kind === "refused"
      ? { text: press.words, tone: "failed" }
      : press.kind === "working"
        ? {
            text: press.words ?? "…",
            tone: "quiet",
            ...(press.words === CHANGE_PRESS_WORDS.checking ? { wraps: true } : {}),
          }
        : null;
  // Whom it waits on is a mark at the row's end, never words; where it stands follows it.
  const word: RowWord | null =
    pressWord ??
    (input.stage?.failed === true
      ? { text: input.stage.words, tone: "failed" }
      : life.tone === "danger"
        ? { text: life.standing ?? life.words, tone: "failed" }
        : input.stage != null
          ? { text: input.stage.words, tone: "quiet" }
          : life.outcome?.glyph === "stopped"
            ? { text: life.words, tone: "quiet" }
            : life.standing !== null
              ? { text: life.standing, tone: "quiet" }
              : // Under way with no Draft of it yet, as the pill's list says it.
                life.phase === 1 && item.change == null
                ? { text: MATE_BAR_WORDS.noDraft, tone: "quiet" }
                : null);
  return {
    phase: life.phase,
    asks: item.need !== undefined || life.yours,
    waits: life.waitsOn === null ? null : { kind: "person", ...life.waitsOn, said: life.words },
    ink: word?.tone === "failed" ? "failed" : "own",
    number,
    word,
    // A refused press says its own sentence in the row's one place for it.
    reason: life.stuck && word?.text === (life.standing ?? life.words) ? life.reason : null,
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
  return listWords(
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
  /** A task that ended stopped or dropped, again as a new task in line (`taskVerbs`' `putBack`). */
  putBack: "Put back in line",
  /** A task's holder on its sheet, pressed to open its chat: "Chat with Lark". */
  conversation: (who: string) => `Chat with ${who}`,
  /** A crew that works it, pressed to open the chat its card stands in: "Signup crew in Lark’s chat". */
  crewConversation: (crew: string, who: string) => `${crew} in ${who}’s chat`,
  /** The way to what its Mate answered, in its chat at the task: the Mate by name where known. */
  reply: (mate: string | null) => (mate === null ? "Read the reply" : `Read ${mate}’s reply`),
} as const;

/** A press the reader makes on a task. */
export type TaskVerb =
  | "approve"
  | "drop"
  | "take"
  | "review"
  | "done"
  | "answer"
  | "retry"
  | "repair";

/**
 * What the reader may do with a task, as its row and its panel offer it: the one press that is
 * their next act (`primary`) — Accept a task held for approval where HQ asks the reader that (and
 * beside it in the panel, Dismiss), Let its Mate try a failed run again where HQ asks the reader that
 * (or, while that would fail again, the repair it waits for, to whoever can make it),
 * Drop a need that broke, Take, Review its change, Mark done, Answer its Mate — and beside it in
 * the panel, the rest the rules let them: Put back, Mark done, Stop, and on a task that ended
 * stopped or dropped, Put back in line. A write under way offers nothing until it lands.
 */
export function taskVerbs(input: {
  readonly row: BoardRow;
  /** The task's verbs as the rules offer them (`boardOffers`); `undefined`: none. */
  readonly offer: BoardTaskOffer | undefined;
  readonly press: RowPress;
  /** Its row's mark as its sheet opened; absent on a row, which opens nothing (`sheetPress`). */
  readonly openedMark?: string | undefined;
}): {
  /** What stands under the presses: the reader's own press, else that its words changed. */
  readonly press: RowPress;
  readonly primary: TaskVerb | null;
  readonly release: boolean;
  readonly done: boolean;
  readonly stop: boolean;
  /** Dismiss a task held for approval, beside its Accept. */
  readonly dismiss: boolean;
  /**
   * Its Mate answered without a change and Mark done is the reader's: what it said, in its chat at
   * the task, comes first, since only that tells them whether it is done; Mark done stands beside.
   */
  readonly reply: boolean;
  /**
   * It ended stopped or dropped: a new task with its title and brief goes in line, where the rules
   * offer it (`BoardTaskOffer.putBack`) and those pass the put's check (`putBackRequest`).
   */
  readonly putBack: boolean;
} {
  const { row, offer } = input;
  const stop = offer?.stop === true && row.status !== "stopping";
  const press = sheetPress(
    input.press.kind === "asking" && !stop ? { kind: "idle" } : input.press,
    row,
    input.openedMark,
  );
  if (offer === undefined || press.kind === "working")
    return {
      press,
      primary: null,
      release: false,
      done: false,
      stop: false,
      dismiss: false,
      reply: false,
      putBack: false,
    };
  const answersOnBoard = row.answer !== undefined && row.question !== null;
  // Only HQ's ask says who may accept a task from outside the team.
  const approves = row.status === "approval" && row.need === "approve";
  const primary: TaskVerb | null = approves
    ? "approve"
    : row.status === "failed" && row.repair !== undefined
      ? row.repair.asked === undefined
        ? "repair"
        : null
      : row.status === "failed" &&
          (row.need === "retry" || (row.response?.kind === "retry" && row.response.may))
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
    press,
    primary,
    release: offer.release,
    done: offer.done && primary !== "done",
    stop,
    dismiss: approves,
    reply: primary === "done" && row.answered && row.route !== null,
    putBack: offer.putBack && putBackRequest(row) !== null,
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
 * from, its needs met, each person's take (who, into which Mate) and put back (who, or its Mate left or lost its data), HQ handing it
 * to a pool Mate, each question its Mate asked and each answer its putter gave (who, never what),
 * each edit of its words (who), and how it ended.
 */
function historyOf(
  task: HqAppTask,
  status: TaskStatus,
  holder: BoardHolder | null,
  holderName: string | null,
  nowMs: number,
  context: BoardContext,
): ReadonlyArray<BoardEvent> {
  const events: Array<{ readonly event: BoardEvent; readonly ms: number }> = [];
  const add = (kind: BoardEvent["kind"], words: string, iso: string | null | undefined) => {
    const at = agoWords(iso, nowMs, { style: "compact" });
    if (at === undefined || iso == null) return;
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
  if (holder?.kind !== "person" && task.startedAt !== null)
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
    else if (event.kind === "taken") {
      const mate = (context.mateName ?? nobody)(event.mateProjectId);
      const into = mate === undefined ? "" : ` into ${mate}`;
      add("taken", `Taken by ${personWords(event.by, context)}${into}`, event.at);
    } else if (event.kind === "released")
      add(
        "released",
        event.by === undefined
          ? "Its Mate left this project or lost its data, the task is open again"
          : `Put back by ${personWords(event.by, context)}`,
        event.at,
      );
    else add("ready", "Its needs were met", event.at);
  }
  add("ended", taskStatusWords(status === "review" ? "done" : status), task.endedAt);
  // Oldest first; moments at one time keep the order they happen in (a stable sort).
  return [...events].sort((a, b) => a.ms - b.ms).map(({ event }) => event);
}

/** What a write to a task under way says in its row. */
const UNDER_WAY: Readonly<Partial<Record<TaskSourceWrite["kind"], string>>> = {
  "task-stop": "Stopping…",
  "task-need-drop": "Dropping the need…",
  "task-take": "Taking it…",
  "task-release": "Releasing…",
  "task-done": "Marking it done…",
  "task-approve": "Accepting…",
  "task-dismiss": "Dismissing…",
  "task-retry": "Asking it to try again…",
  "task-put": "Putting it back in line…",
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
  if (action?.kind === "working")
    return {
      kind: "working",
      words: action.checking ? CHANGE_PRESS_WORDS.checking : (UNDER_WAY[action.verb] ?? "…"),
    };
  if (action?.kind === "failed" || action?.kind === "unresolved")
    return { kind: "refused", words: action.words };
  return { kind: "idle" };
}

/**
 * A sheet's press on a task that waits for approval: at rest over words that changed since the
 * sheet opened (`openedMark`, its row's mark then), it says so where a refusal stands, as HQ's
 * refusal of an Accept that came before the change was read does.
 */
export function sheetPress(
  press: RowPress,
  row: Pick<BoardRow, "status" | "wordsMark">,
  openedMark: string | undefined,
): RowPress {
  return press.kind === "idle" &&
    row.status === "approval" &&
    openedMark !== undefined &&
    row.wordsMark !== openedMark
    ? { kind: "refused", words: ASK_CHANGED_WORDS }
    : press;
}

/** A task's words as its fields opened on them. */
export type OpenedWords = Pick<BoardRow, "title" | "brief" | "wordsMark">;

/**
 * The edit of a task whose fields opened on `opened`, trimmed: what the person changed and the mark
 * of the words they changed it from; `null`: nothing changed.
 */
export function wordsEdit(
  opened: OpenedWords,
  typed: { readonly title: string; readonly brief: string },
): HqEditTaskRequest | null {
  const title = typed.title.trim();
  const brief = typed.brief.trim();
  const changed = {
    ...(title === opened.title ? {} : { title }),
    ...(opened.brief === null || brief === opened.brief ? {} : { brief }),
  };
  return Object.keys(changed).length === 0
    ? null
    : {
        ...changed,
        ...(opened.wordsMark === undefined ? {} : { wordsMark: opened.wordsMark }),
      };
}

/** A row's own words on the Board. */
export const BOARD_ROW_WORDS = {
  /** Merged, and HQ's release does not carry it (`BoardChangeItem.outsideRelease`). */
  outsideRelease: "Not in the release",
} as const;

/**
 * What the Board says where it holds no task: one with none at all names what is missing and how
 * work comes (`none`); an empty Backlog beside other lanes' work names what it is for (`backlog`).
 */
export const NO_TASKS_WORDS = {
  none: {
    title: "Nothing on the Board yet",
    line: "Add a task to keep it for later, or ask a Mate to start on something now.",
  },
  backlog: {
    /** Named after the Mate whose panel it stands in. */
    line: (mate: string) =>
      `Keep ideas and to-dos here. You can assign them to ${mate} or another Mate later.`,
  },
} as const;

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
  // Since its save was sent, the task's latest write is that save. One sent before the fields
  // opened again is still under way, and a second save over it waits.
  const edit = open.sent ? action : undefined;
  return {
    kind: "editing",
    saving: action?.kind === "working" && action.verb === "task-edit",
    refused: edit?.kind === "failed" || edit?.kind === "unresolved" ? edit.words : null,
  };
}

/**
 * Where the main lane's History leads: main's commits in the Git browser, one link per repository
 * of the project. Empty while HQ has not said them, or the project has none.
 */
export function mainHistoryLinks(
  appId: string,
  repos: ReadonlyArray<{ readonly name: string }> | undefined,
): ReadonlyArray<GitLink> {
  return (repos ?? []).map(({ name }) => ({ appId, repo: name, view: "commits" }));
}
