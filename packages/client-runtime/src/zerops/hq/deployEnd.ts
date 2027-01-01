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

const DEPLOY_STAND_TONE: Readonly<Record<DeployStand, GroupRowTone>> = {
  moving: "pending",
  live: "good",
  failed: "bad",
  refused: "bad",
  skipped: "neutral",
  "gave-way": "neutral",
  unknown: "neutral",
};

/** Why a deploy did not land: HQ's verdict on it where it has one, else what the job kept. */
export function deployWhy(job: Pick<HqJob, "says" | "reason">): string | undefined {
  return job.says?.line.trim() || job.reason?.trim() || undefined;
}

type Verdict = Pick<HqJob, "says" | "turn" | "may">;

export function deployVerdictOf({ says, turn, may }: Verdict): Verdict {
  return { says, turn, may };
}

export function deployMay(job: Verdict): readonly string[] | undefined {
  if (job.says === undefined && job.turn === undefined && job.may === undefined) return undefined;
  return job.says?.word.trim() && job.says.label.trim() && job.says.line.trim() && job.turn?.trim()
    ? (job.may ?? []).filter((entry) => entry.not === undefined).map((entry) => entry.act)
    : [];
}

export function deployEndTone(job: HqJob): GroupRowTone {
  if (!job.says) return DEPLOY_STAND_TONE[deployStand(job)];
  if (job.says.moving) return "pending";
  if (job.says.tone === "danger") return "bad";
  return job.says.tone === "success" ? "good" : "neutral";
}
