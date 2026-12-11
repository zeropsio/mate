import type { HqAppTask, HqTaskLane, HqTaskProgressState } from "@t3tools/shared/hqIntake";
import type { HqWorkVerdict } from "@t3tools/shared/hqWork";

import { knownWorkState, PHASE_WORDS, type WorkState } from "../phaseWords.ts";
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

/** A taken task its Mate answered without a change, and whether it waits on the reader. */
export interface TaskAnswered {
  /** The reader may mark it done: its next step, Mark done or asking its Mate again, is theirs. */
  readonly yours: boolean;
}

/**
 * Whether its Mate answered a taken task: its Mate finished with no change of it, no brief of it
 * queued and no crew run on it. Its work stays In progress, and the next step is its taker's: it
 * waits on the reader where they may mark it done (`BoardTaskOffer.done`). `null`: not answered.
 * A crew that ran on it, at work or ended, says where it stands itself: a stopped run's work is
 * still with its crew and may wait on the reader's Accept, a finished one's went into a Draft.
 */
export function answeredByItsMate(input: {
  readonly status: TaskStatus;
  readonly change: unknown;
  readonly briefQueued: boolean;
  readonly workingOnIt: boolean;
  readonly crew: HqTaskProgressState | null | undefined;
  readonly mayMarkDone: boolean;
}): TaskAnswered | null {
  return input.status === "taken" &&
    input.change === null &&
    !input.briefQueued &&
    !input.workingOnIt &&
    input.crew == null
    ? { yours: input.mayMarkDone }
    : null;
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

/** Task receipts use the same phase heading as their lane. */
export function taskWorkWord(step: ReturnType<typeof taskWorkStep>): string {
  if (step.state === "merged") return PHASE_WORDS.stage;
  if (step.state === "live") return PHASE_WORDS.production;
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
