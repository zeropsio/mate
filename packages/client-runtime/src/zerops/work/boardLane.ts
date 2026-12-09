/**
 * The Board's lanes and how far back its ended lanes show: the lane a task's status and Work stand
 * in, which lanes hold ended work, and how many of those ended this week.
 */
import type { WorkState } from "../phaseWords.ts";
import { taskWorkStep, type TaskStatus } from "./taskWork.ts";

/** How many tasks History shows until the rest are asked for, and Merged and Live at least; HQ answers more. */
export const RECENT_SHOWN = 5;

/** How far back Merged and Live show their tasks until the earlier ones are asked for: a week. */
export const LIVE_SHOWN_MS = 7 * 24 * 60 * 60 * 1000;

export function countRecent(
  rows: ReadonlyArray<{ readonly endedAt?: string | null | undefined }>,
  nowMs: number,
) {
  return rows.filter(({ endedAt }) => nowMs - Date.parse(endedAt ?? "") < LIVE_SHOWN_MS).length;
}

/** The Board's lanes. */
export type Lane = "queued" | "progress" | "review" | "merged" | "live" | "history";

/** A lane of ended tasks, which shows its latest few until the rest are asked for (`Board.shown`). */
export const isEndedLane = (lane: Lane): boolean =>
  lane === "merged" || lane === "live" || lane === "history";

/** The lane a status stands in: its stop's, whether or not it waits on the reader. */
export function laneOf(status: TaskStatus, standing?: WorkState): Lane {
  return workLane(status, taskWorkStep(status, standing).state);
}

/** The lane of a status whose Work stands in `state`. */
export function workLane(status: TaskStatus, state: WorkState): Lane {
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
      return "history";
    case "making":
      return "progress";
  }
}
