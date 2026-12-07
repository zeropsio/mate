/**
 * Where an automated Mate's task stands, in one vocabulary for every surface that says it — the
 * task conversation's session band, the project's Automation board, the menu row, Usage: the
 * same word for the same state, and the same dot beside it. Time means one thing too: how long
 * the task worked (`workedWords`, never the wall time since it came), and for one that ended,
 * when it ended (`endedWords`).
 */
import type { ReleaseStanding } from "@t3tools/client-runtime/data";
import { knownWorkState, type WorkState } from "@t3tools/client-runtime/zerops";
import {
  taskWorkStep,
  taskWorkWord,
  type TaskStatus,
} from "@t3tools/client-runtime/zerops/work/taskWork";
import type { HqAppTask, HqTaskProgressState } from "@t3tools/shared/hqIntake";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { workReference } from "@t3tools/shared/hqWork";

export type { TaskStatus };

export type OpenTaskChange = Pick<HqNavigationChange, "repo" | "number" | "work">;

/**
 * The change that is a task's work, as HQ's verdict names it (`work.key`): its open change, else
 * its merged one, else, once the task ended, the last it closed. A task still held whose every
 * change closed unmerged is its own work again, and has none. An HQ that answers no verdict: the
 * change it lists.
 */
export function taskWorkChange(
  task: Pick<HqAppTask, "change" | "changes" | "work">,
): NonNullable<HqAppTask["change"]> | null {
  const listed = task.change ?? task.changes?.at(-1) ?? null;
  return task.work === undefined ? listed : workReference(task.work.key).change;
}

export function linkedTaskStanding(
  link: HqAppTask["change"] | undefined,
  changes: ReadonlyArray<OpenTaskChange> | undefined,
): WorkState | undefined {
  if (link == null) return undefined;
  return knownWorkState(
    changes?.find((change) => change.repo === link.repo && change.number === link.number)?.work
      ?.state,
  );
}

export function taskStatusWords(
  status: TaskStatus,
  standing?: Parameters<typeof taskWorkStep>[1],
  mateName?: string,
): string {
  return taskWorkWord(taskWorkStep(status, standing, mateName));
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

/** A taken task waits for its taker once its Mate and crew finish without opening a change. */
export function answeredByItsMate(input: {
  readonly status: TaskStatus;
  readonly change: unknown;
  readonly briefQueued: boolean;
  readonly workingOnIt: boolean;
  readonly crew: HqTaskProgressState | null | undefined;
}): boolean {
  const crewAtIt = input.crew === "working" || input.crew === "waiting" || input.crew === "paused";
  return (
    input.status === "taken" &&
    input.change === null &&
    !input.briefQueued &&
    !input.workingOnIt &&
    !crewAtIt
  );
}

/** The last task whose brief reached this Mate, using HQ's recorded start. */
export function taskInHand(
  tasks: ReadonlyArray<{
    readonly id: string;
    readonly taker?:
      | Pick<NonNullable<HqAppTask["taker"]>, "kind" | "mateProjectId">
      | null
      | undefined;
    readonly startedAt?: string | null | undefined;
  }>,
  projectId: string,
): string | null {
  let latest: { readonly id: string; readonly at: number } | null = null;
  for (const task of tasks) {
    if (task.taker?.kind !== "person" || task.taker.mateProjectId !== projectId) continue;
    const at = Date.parse(task.startedAt ?? "");
    if (!Number.isNaN(at) && (latest === null || at > latest.at)) latest = { id: task.id, at };
  }
  return latest?.id ?? null;
}

/**
 * Where a task stands by its own record (`HqAppTask`), as HQ's Board says it: `review` is HQ's for a
 * done or taken task while a change linked to it is open (`with=review`).
 */
export function recordStatus(task: Pick<HqAppTask, "state">): TaskStatus {
  return task.state === "assigned" ? "starting" : task.state;
}

/**
 * Whether nobody has started a task, as the Board files it: by HQ's verdict on its work where HQ
 * gives one (a task never taken whose linked change went out is live, not waiting), else by its
 * own record. Only such a task is one to give a crew.
 */
export function taskNotStarted(
  task: Pick<HqAppTask, "state"> & {
    readonly work?: Pick<NonNullable<HqAppTask["work"]>, "state"> | undefined;
  },
): boolean {
  return taskWorkStep(recordStatus(task), task.work?.state).state === "notStarted";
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
