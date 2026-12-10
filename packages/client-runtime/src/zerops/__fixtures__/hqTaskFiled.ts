import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { changeWorkKey, taskWorkKey } from "@t3tools/shared/hqWork";

/**
 * The Work state HQ gives a task of each state whose Work nothing else moved (mate-hq `taskState`).
 * Its open change's stop, a merged change's production, or a retry HQ offers stand it elsewhere; a case
 * that needs one gives that Work itself.
 */
const UNMOVED = {
  held: "notStarted",
  approval: "notStarted",
  queued: "notStarted",
  taken: "making",
  assigned: "making",
  working: "making",
  waiting: "making",
  stopping: "making",
  review: "making",
  done: "ended",
  merged: "merged",
  closed: "ended",
  failed: "ended",
  stopped: "ended",
} as const satisfies Record<HqAppTask["state"], HqAppTask["work"]["state"]>;

/**
 * The lane HQ files a task in (mate-hq `work.TaskLane`): stopped or closed whatever its Work, its Work's
 * own stop while that has not ended, Making for a failed task, else Done.
 */
function hqLane(state: HqAppTask["state"], work: HqAppTask["work"]["state"]): HqAppTask["lane"] {
  if (state === "stopped" || state === "closed") return "stopped";
  // HQ never answers an unknown Work for a task; a fixture reads it as ended.
  if (work !== "ended" && work !== "unknown") return work;
  return state === "failed" ? "making" : "done";
}

/**
 * HQ's Work verdict and Board lane on a task as its record carries them: the given Work, else the one
 * its state stands for, keyed by its change if it has one.
 */
export function hqFiled(
  id: string,
  title: string,
  state: HqAppTask["state"],
  change: HqAppTask["change"] = null,
  work?: HqAppTask["work"],
): Pick<HqAppTask, "work" | "lane"> {
  const verdict = work ?? {
    key: change === null ? taskWorkKey(id) : changeWorkKey(change.number),
    title,
    state: UNMOVED[state],
    stands: null,
  };
  return { work: verdict, lane: hqLane(state, verdict.state) };
}
