/**
 * A task's session, as its conversation's card and bar draw it: where the task stands in one word, what
 * it cost and how long it worked as its Mate last reported, the change and pull request it made,
 * and whether a person can stop it now. The Mate's latest task is read from HQ's navigation (live);
 * a task before it from the task's own record (`HqAppTask`, the application's task board).
 */
import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import type { ReleaseStanding } from "@t3tools/client-runtime/data";
import type { WorkState } from "@t3tools/client-runtime/zerops";
import {
  MATE_TASKS_CONVERSATION_ID,
  mateTaskIdOfConversation,
  type MateTaskSource,
} from "@t3tools/contracts";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import { nextOnItsMate, type HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqNavigationMateTask } from "@t3tools/shared/hqStream";

import {
  answeredByItsMate,
  recordStatus,
  type TaskAnswered,
} from "@t3tools/client-runtime/zerops/work/taskWork";
import { taskChain } from "./automatedMate.logic";
import {
  isLiveStatus,
  isStoppableStatus,
  releasedStatus,
  taskWorkChange,
  taskWorkStanding,
  type TaskStatus,
} from "@t3tools/client-runtime/zerops/work/taskStatus";

export interface TaskSessionInput {
  /** The task the conversation's first message brought. */
  readonly source: MateTaskSource;
  /** HQ's id of the task the session is of (`sessionTaskId`); `null` where none is named. */
  readonly taskId: string | null;
  /** Its Mate's latest task (`HqNavigationMate.task`): `undefined` while not read. */
  readonly current: HqNavigationMateTask | null | undefined;
  /** The conversation's active run is in this task's chapter. */
  readonly working: boolean;
  /** The task's own record on its application's board, by its id, when read. */
  readonly record: HqAppTask | undefined;
  /**
   * Where its change stands in production once merged (`useReleaseStanding`): `undefined` while
   * HQ has not answered; merged where its record is not on the Board's read (nothing more said).
   */
  readonly released: ReleaseStanding | undefined;
  /** The person may stop it: an Owner or Admin, its putter or its taker (`stopTaskPermission`). */
  readonly canStop: boolean;
  /** The person may mark it done: its taker (`doneTaskPermission`). */
  readonly canMarkDone: boolean;
  /** Where this account's latest write to it stands (`appTaskWrites`); absent: none made. */
  readonly stop?: TaskWriteAction | undefined;
}

export interface TaskSession {
  /** Not known: nothing is said. */
  readonly status: TaskStatus | null;
  readonly linkedStanding?: WorkState | undefined;
  /** Whether HQ says the task's work can reach Production, on its record; absent: not said. */
  readonly reach?: NonNullable<HqAppTask["work"]>["reach"];
  readonly detail?: string | null | undefined;
  readonly endedAt?: string | undefined;
  /** HQ's task, to stop it by. */
  readonly taskId: string | null;
  readonly stoppable: boolean;
  readonly workedMs: number | null;
  readonly spentUsd: number | null;
  readonly change: { readonly repo: string; readonly number: number } | null;
  readonly pullRequest: HqPullRequest | null;
  /**
   * A task the person took whose brief still waits behind the turn under way, as HQ's record says
   * (`nextOnItsMate`): its chapter says Up next (`chapterStanding`). Absent: not.
   */
  readonly briefQueued?: true;
  /**
   * A task the person took whose run and crew have finished without a change (`answeredByItsMate`).
   * HQ ends such a task on its taker's Mark done.
   */
  readonly answered?: TaskAnswered;
}

const UNKNOWN: TaskSession = {
  status: null,
  taskId: null,
  stoppable: false,
  workedMs: null,
  spentUsd: null,
  change: null,
  pullRequest: null,
};

/**
 * Where the Mate's latest task stands, as navigation says it, while it is this one. HQ says a task
 * its Mate finished with an open linked change (`done`). An older HQ can omit both `ended` and
 * `done`; the task record or an open pull request then supplies the link state. `undefined`: it
 * is not this task, or it has not been read.
 */
function fromNavigation(input: TaskSessionInput): TaskStatus | undefined {
  const chain = taskChain(input.source, input.current, input.working, input.taskId);
  switch (chain.kind) {
    case "unknown":
    case "earlier":
      return undefined;
    case "ended":
      // Older HQ can name the task as ended while its pull request is still open.
      return chain.ended === "done" && chain.pullRequest !== undefined
        ? chain.pullRequest.state === "open"
          ? "review"
          : chain.pullRequest.state
        : chain.ended;
    case "working":
    case "waiting":
    case "stopping":
      return chain.kind;
    case "pull-request":
      return chain.pullRequest.state === "open" ? "review" : chain.pullRequest.state;
    case "done":
      return chain.pullRequest === undefined || chain.pullRequest.state === "open"
        ? "review"
        : chain.pullRequest.state;
    case "at-rest": {
      const recorded = input.record === undefined ? undefined : recordStatus(input.record);
      if (recorded === "review" || recorded === "starting" || recorded === "taken") return recorded;
      // Its Mate holds it: never queued, and not over while navigation says it is not.
      return "working";
    }
  }
}

/**
 * HQ's id of the task a conversation's session is of: the one its latest brief names (an automated
 * Mate's one conversation, a turn per task); else the one an older server's conversation is named
 * by; else, in the one conversation before its brief is read, the task its Mate is on now.
 */
export function sessionTaskId(input: {
  /** The task's id its latest brief carries (`conversationBrief`); `null` where it carries none. */
  readonly brief: string | null;
  readonly conversationId: string;
  /** Its Mate's latest task (`HqNavigationMate.task`): `undefined` while not read. */
  readonly current: HqNavigationMateTask | null | undefined;
}): string | null {
  if (input.brief !== null) return input.brief;
  const named = mateTaskIdOfConversation(input.conversationId);
  if (named !== undefined) return named;
  return input.conversationId === MATE_TASKS_CONVERSATION_ID ? (input.current?.id ?? null) : null;
}

export function taskSession(input: TaskSessionInput): TaskSession {
  const { current, record } = input;
  const said = fromNavigation(input);
  // HQ's record says a stop was taken before navigation does: it is stopping.
  const live =
    said !== undefined && isStoppableStatus(said) && record?.state === "stopping"
      ? "stopping"
      : said;
  const mine = live === undefined ? undefined : (current ?? undefined);
  const recorded = live ?? (record === undefined ? undefined : recordStatus(record));
  // A merged task stands where its change stands in production, once HQ said it.
  const status = recorded === undefined ? undefined : releasedStatus(recorded, input.released);
  if (status === undefined) return UNKNOWN;
  // A stop sent and not yet shown in what HQ says: it is stopping from the press on.
  const pressed =
    input.stop?.kind === "working" && input.stop.verb === "task-stop" && isLiveStatus(status);
  const shown: TaskStatus = pressed ? "stopping" : status;
  const taskId = input.taskId ?? mine?.id ?? record?.id ?? null;
  const recordPr = record?.pullRequest ?? null;
  const briefQueued = record !== undefined && nextOnItsMate(record);
  const change = record === undefined ? null : taskWorkChange(record);
  const linkedStanding =
    shown === "review" || shown === "failed" ? taskWorkStanding(record) : undefined;
  const endedAt = mine?.endedAt ?? record?.endedAt;
  const answered = answeredByItsMate({
    status: shown,
    change,
    briefQueued,
    workingOnIt: input.working,
    crew: record?.progress?.state,
    mayMarkDone: input.canMarkDone,
  });
  return {
    status: shown,
    ...(linkedStanding === undefined ? {} : { linkedStanding }),
    ...(record?.work?.reach === undefined ? {} : { reach: record.work.reach }),
    ...(record?.detail == null ? {} : { detail: record.detail }),
    ...(endedAt == null ? {} : { endedAt }),
    ...(briefQueued ? { briefQueued: true as const } : {}),
    ...(answered === null ? {} : { answered }),
    taskId,
    stoppable: input.canStop && taskId !== null && isStoppableStatus(shown),
    workedMs: mine?.workedMs ?? record?.workedMs ?? null,
    spentUsd: mine?.spentUsd ?? record?.spentUsd ?? null,
    // A taken task's change is the latest its taker's Mate linked to it.
    change,
    pullRequest:
      mine?.pullRequest ??
      (recordPr === null
        ? null
        : {
            ...recordPr,
            state:
              record?.state === "merged"
                ? "merged"
                : record?.state === "closed"
                  ? "closed"
                  : "open",
          }),
  };
}

/** What a task cost in US dollars, to the cent: "$0.42", "<$0.01". */
export function spentWords(usd: number): string {
  if (usd > 0 && usd < 0.005) return "<$0.01";
  return `$${usd.toFixed(2)}`;
}
