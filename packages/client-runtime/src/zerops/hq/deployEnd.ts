import type { GroupRowTone } from "../groupRows.ts";
import type { HqJob } from "./environments.ts";

export type DeployStand =
  | "moving"
  | "live"
  | "failed"
  | "refused"
  | "skipped"
  | "gave-way"
  | "unknown";

export function deployStand(job: Pick<HqJob, "state" | "verifiedVersionId">): DeployStand {
  switch (job.state) {
    case "queued":
    case "submitting":
    case "building":
      return "moving";
    case "live":
    case "failed":
    case "refused":
    case "skipped":
    case "unknown":
      return job.state;
    case "superseded":
      return "gave-way";
    case "unresolved":
      return job.verifiedVersionId != null ? "live" : "unknown";
  }
}

export const DEPLOY_STAND_TONE: Readonly<Record<DeployStand, GroupRowTone>> = {
  moving: "pending",
  live: "good",
  failed: "bad",
  refused: "bad",
  skipped: "neutral",
  "gave-way": "neutral",
  unknown: "neutral",
};
