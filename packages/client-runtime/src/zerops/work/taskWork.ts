import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqWorkVerdict } from "@t3tools/shared/hqWork";

import { PHASE_WORDS } from "../phaseWords.ts";
import { unnamedStandingReader } from "../standingReader.ts";
import { workStep, type WorkStepRow } from "./workStep.ts";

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
) {
  const verdict = typeof work === "string" ? { state: work } : work;
  const state =
    status === "closed" || status === "stopped"
      ? "ended"
      : status === "failed" && (verdict?.state === "ended" || verdict?.state === undefined)
        ? "making"
        : (verdict?.state ?? recordedTaskWorkState(status));
  const run =
    status === "starting" ||
    status === "stopping" ||
    status === "done" ||
    status === "closed" ||
    status === "stopped"
      ? status
      : undefined;
  const failed = verdict?.failed ?? [];
  return workStep(
    {
      ...verdict,
      state,
      failed: status === "failed" && !failed.includes("task") ? [...failed, "task"] : failed,
      taskStanding: run === undefined ? undefined : { offers: [], run },
    },
    {},
    { ...unnamedStandingReader, mateName },
  );
}

/** Task receipts use the same phase heading as their lane. */
export function taskWorkWord(step: ReturnType<typeof taskWorkStep>): string {
  if (step.state === "merged") return PHASE_WORDS.stage;
  if (step.state === "live") return PHASE_WORDS.production;
  return step.word.replace(/^./u, (first) => first.toUpperCase());
}

function recordedTaskWorkState(status: TaskStatus): HqWorkVerdict["state"] {
  switch (status) {
    case "held":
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
