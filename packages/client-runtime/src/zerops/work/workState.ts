import type { HqChange, HqChangeStanding } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import type { ReleaseStanding } from "../releaseStanding.ts";
import type { Work } from "./works.ts";

export type WorkState = "notStarted" | "making" | "checked" | "merged" | "live" | "ended";

export type WorkHome = "working" | "checked" | "merged" | "live" | "ended";

type TaskFacts = Pick<HqAppTask, "state" | "taker">;
type ChangeFacts = {
  readonly state?: HqChange["state"] | undefined;
  readonly standing?: HqChangeStanding | undefined;
  readonly acceptedVersion?: HqNavigationChange["acceptedVersion"] | undefined;
};

/** Read the current work from HQ's list evidence, with no selected version or reader input. */
export function workState(
  work: Work<TaskFacts, ChangeFacts>,
  release?: ReleaseStanding,
): WorkState {
  if (work.kind === "change") {
    const { state, standing, acceptedVersion } = work.change;
    const accepted = standing?.change;
    if (state === "merged" || accepted?.kind === "merged")
      return release === "live" ? "live" : "merged";
    if (state === "closed" || accepted?.kind === "dropped") return "ended";
    if (standing?.draft != null || accepted?.kind === "newer-work") return "making";
    return acceptedVersion !== undefined || accepted != null ? "checked" : "making";
  }
  switch (work.task.state) {
    case "queued":
    case "held":
      return work.task.taker == null ? "notStarted" : "making";
    case "taken":
    case "assigned":
    case "working":
    case "waiting":
    case "stopping":
    case "review":
      return "making";
    case "merged":
      return release === "live" ? "live" : "merged";
    case "done":
    case "closed":
    case "stopped":
    case "failed":
      return "ended";
  }
}

export function homeOf(state: WorkState): WorkHome {
  switch (state) {
    case "notStarted":
    case "making":
      return "working";
    case "checked":
    case "merged":
    case "live":
    case "ended":
      return state;
  }
}
