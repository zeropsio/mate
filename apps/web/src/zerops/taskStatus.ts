/**
 * Where an automated Mate's task stands, in one vocabulary for every surface that says it — the
 * task conversation's session band, the project's Automation board, the menu row, Usage: the
 * same word for the same state, and the same dot beside it. Time means one thing too: how long
 * the task worked (`workedWords`, never the wall time since it came), and for one that ended,
 * when it ended (`endedWords`).
 */
import {
  WORK_STATE_WORDS,
  workState,
  type ReleaseStanding,
  type WorkState,
} from "@t3tools/client-runtime/zerops";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

export type TaskStatus =
  | "held"
  | "queued"
  | "taken"
  | "starting"
  | "working"
  | "waiting"
  | "stopping"
  | "review"
  | "merged"
  | "unreleased"
  | "live"
  | "final"
  | "closed"
  | "done"
  | "failed"
  | "stopped";

/**
 * Each status in a word or two, as every surface says it beside its dot: the Board's lane words
 * where a lane holds it, including the phase words for its work.
 */
export const TASK_STATUS_WORDS: Readonly<Record<Exclude<TaskStatus, "review">, string>> = {
  held: "Waits for other tasks",
  queued: "Queued",
  taken: WORK_STATE_WORDS.making,
  starting: "Starting",
  working: "Working",
  waiting: "Waiting for you",
  stopping: "Stopping",
  merged: WORK_STATE_WORDS.merged,
  unreleased: WORK_STATE_WORDS.merged,
  live: WORK_STATE_WORDS.live,
  final: WORK_STATE_WORDS.merged,
  closed: "Closed",
  done: "Done",
  failed: "Failed",
  stopped: "Stopped",
};

export type OpenTaskChange = Pick<
  HqNavigationChange,
  "repo" | "number" | "standing" | "acceptedVersion"
>;

export function linkedTaskStanding(
  link: HqAppTask["change"] | undefined,
  changes: ReadonlyArray<OpenTaskChange> | undefined,
): WorkState | undefined {
  if (link == null) return undefined;
  const change = changes?.find(
    (change) => change.repo === link.repo && change.number === link.number,
  );
  return change === undefined ? undefined : workState({ kind: "change", change, task: null });
}

export function taskStatusWords(status: TaskStatus, standing?: WorkState): string {
  if (status !== "review") return TASK_STATUS_WORDS[status];
  return WORK_STATE_WORDS[standing ?? "making"];
}

/** What a status's dot means: its Mate at work, a person needed, a change to look at, a failure, or quiet. */
export type TaskTone = "working" | "needs" | "review" | "finished" | "failed" | "quiet";

const TASK_STATUS_TONE: Readonly<Record<TaskStatus, TaskTone>> = {
  held: "quiet",
  queued: "quiet",
  taken: "working",
  starting: "quiet",
  working: "working",
  waiting: "needs",
  stopping: "quiet",
  review: "review",
  merged: "finished",
  unreleased: "finished",
  live: "finished",
  final: "finished",
  closed: "quiet",
  done: "finished",
  failed: "failed",
  stopped: "quiet",
};

/** What a status's dot means, which its surface draws in its own tone. */
export const taskStatusTone = (status: TaskStatus): TaskTone => TASK_STATUS_TONE[status];

/** A task not over yet: HQ can stop it, and it is on the board's At work or Queued. */
export const isLiveStatus = (status: TaskStatus): boolean =>
  status === "held" ||
  status === "queued" ||
  status === "taken" ||
  status === "starting" ||
  status === "working" ||
  status === "waiting" ||
  status === "stopping";

/** Whether a person's Stop applies: live, and no stop taken yet. */
export const isStoppableStatus = (status: TaskStatus): boolean =>
  isLiveStatus(status) && status !== "stopping";

/** A taken task's press that ends it, its taker's once its Mate answered it (`answeredByItsMate`). */
export const MARK_DONE_WORDS = "Mark done";

/**
 * A taken task its Mate answered: taken by a person, no change linked to it, its brief not waiting
 * behind another turn, and its Mate not at work on it. HQ ends such a task only on its taker's
 * Mark done, so it waits on them: its chapter says Answered, the Board and Work file it with what
 * waits on them, its line short of Done. Every surface reads this one answer.
 */
export function answeredByItsMate(input: {
  readonly status: TaskStatus;
  readonly change: unknown;
  readonly briefQueued: boolean;
  /** Its Mate works on it now, as the surface knows it. */
  readonly workingOnIt: boolean;
}): boolean {
  return (
    input.status === "taken" && input.change === null && !input.briefQueued && !input.workingOnIt
  );
}

/**
 * The task a person's Mate has in hand, by its id: of the tasks people took into it that the Board
 * holds, the one whose brief reached its agent last (the newest `startedAt`, which HQ sets once the
 * Mate said so); `null` where none has, each still waiting behind the turn under way. While that
 * Mate works, it works on this task and on no other it holds. It mirrors `chapterTaskKey`, which
 * reads the same fact from the Mate's conversation: the task whose brief opened its latest turn.
 */
export function taskInHand(
  tasks: ReadonlyArray<{
    readonly id: string;
    readonly startedAt?: string | null | undefined;
    readonly taker?: { readonly kind: string; readonly mateProjectId: string } | null | undefined;
  }>,
  projectId: string,
): string | null {
  let inHand: { readonly id: string; readonly at: number } | null = null;
  for (const task of tasks) {
    if (task.taker?.kind !== "person" || task.taker.mateProjectId !== projectId) continue;
    const at = Date.parse(task.startedAt ?? "");
    if (!Number.isNaN(at) && (inHand === null || at > inHand.at)) inHand = { id: task.id, at };
  }
  return inHand?.id ?? null;
}

/**
 * Where a task stands by its own record (`HqAppTask`), as HQ's Board says it: `review` is HQ's for a
 * done or taken task while a change linked to it is open (`with=review`).
 */
export function recordStatus(task: Pick<HqAppTask, "state">): TaskStatus {
  return task.state === "assigned" ? "starting" : task.state;
}

/**
 * A merged task's status once HQ said where its change stands (`taskReleaseStanding`): live in a
 * production, waiting for a release, final where its application has no production Mate delivers
 * to, or merged with nothing more said. `undefined` while HQ has
 * not been asked; every other status stands as it is.
 */
export function releasedStatus(
  status: TaskStatus,
  standing: ReleaseStanding | undefined,
): TaskStatus | undefined {
  if (status !== "merged") return status;
  switch (standing) {
    case undefined:
      return undefined;
    case "live":
      return "live";
    case "waiting":
      return "unreleased";
    case "final":
      return "final";
    case "merged":
      return "merged";
  }
}

/** How long a task worked, at the minute its Mate reports it: "<1m", "12m", "1h 04m". */
export function workedWords(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${String(minutes)}m`;
  return `${String(Math.floor(minutes / 60))}h ${String(minutes % 60).padStart(2, "0")}m`;
}

/** When a task ended, as of `nowMs`: "just now", "4m ago", "3h ago", "2d ago"; null unknown. */
export function endedWords(endedAt: string | null, nowMs: number): string | null {
  const at = endedAt === null ? Number.NaN : Date.parse(endedAt);
  if (!Number.isFinite(at)) return null;
  const minutes = Math.max(0, Math.floor((nowMs - at) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${String(minutes)}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)}h ago`;
  return `${String(Math.floor(hours / 24))}d ago`;
}
