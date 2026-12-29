import { saysNotBegun, type HqAppTask, type HqTaskLane } from "@t3tools/shared/hqIntake";
import type { HqWorkVerdict } from "@t3tools/shared/hqWork";

import { knownWorkState, LANDED_WORDS, type WorkState } from "../phaseWords.ts";
import { unnamedStandingReader } from "../standingReader.ts";
import { workStep, type WorkStep, type WorkStepRow } from "./workStep.ts";

export type TaskStatus =
  | Exclude<HqAppTask["state"], "assigned">
  | "starting"
  | "unreleased"
  | "live"
  | "final";

/** Project a task's Work. Its recorded run still supplies activity and how it ended. */
export function taskWorkStep(
  status: TaskStatus,
  work?: HqWorkVerdict["state"] | WorkStepRow,
  mateName = "Its Mate",
): WorkStep & { readonly state: WorkState } {
  const verdict = typeof work === "string" ? { state: work } : work;
  // A Work verdict HQ leaves unsaid or unknown: the task's own record says where it stands.
  const said = knownWorkState(verdict?.state);
  const state: WorkState = said ?? recordedTaskWorkState(status);
  const run =
    status === "approval" ||
    status === "starting" ||
    status === "stopping" ||
    status === "done" ||
    status === "closed" ||
    status === "stopped"
      ? status
      : undefined;
  const failed = verdict?.failed ?? [];
  const step = workStep(
    {
      ...verdict,
      state,
      failed: status === "failed" && !failed.includes("task") ? [...failed, "task"] : failed,
      taskStanding: run === undefined ? undefined : { offers: [], run },
    },
    { ...unnamedStandingReader, mateName },
  );
  return { ...step, state };
}

/** The Work state of the Board lane HQ files a task in: an open lane's own, an outcome lane's `ended`. */
export function taskLaneWork(lane: HqTaskLane): WorkState {
  return lane === "done" || lane === "stopped" ? "ended" : lane;
}

/** A task's own record as its session reads it: where it stands, its work, its run and its pull request. */
export type TaskRecord = Pick<
  HqAppTask,
  "id" | "state" | "lane" | "work" | "detail" | "endedAt" | "workedMs" | "spentUsd" | "pullRequest"
>;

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
 * The last task whose brief reached this Mate, using HQ's recorded start. A task HQ says has not
 * begun (`stands`) is never it, though an older Mate's reads as started from its take.
 */
export function taskInHand(
  tasks: ReadonlyArray<{
    readonly id: string;
    readonly taker?:
      | Pick<NonNullable<HqAppTask["taker"]>, "kind" | "mateProjectId">
      | null
      | undefined;
    readonly startedAt?: string | null | undefined;
    readonly stands?: HqAppTask["stands"];
  }>,
  projectId: string,
): string | null {
  let latest: { readonly id: string; readonly at: number } | null = null;
  for (const task of tasks) {
    if (task.taker?.kind !== "person" || task.taker.mateProjectId !== projectId) continue;
    if (saysNotBegun(task.stands)) continue;
    const at = Date.parse(task.startedAt ?? "");
    if (!Number.isNaN(at) && (latest === null || at > latest.at)) latest = { id: task.id, at };
  }
  return latest?.id ?? null;
}

/** A task's receipt says what landed, Merged then Live, never its lane's place name. */
export function taskWorkWord(step: ReturnType<typeof taskWorkStep>): string {
  if (step.state === "merged") return LANDED_WORDS.merged;
  if (step.state === "live") return LANDED_WORDS.live;
  return step.word.replace(/^./u, (first) => first.toUpperCase());
}

function recordedTaskWorkState(status: TaskStatus): WorkState {
  switch (status) {
    case "held":
    case "approval":
    case "queued":
      return "notStarted";
    case "unreleased":
    case "final":
    case "merged":
      return "merged";
    case "live":
      return "live";
    case "done":
    case "closed":
    case "stopped":
      return "ended";
    default:
      return "making";
  }
}
