import {
  platformWord,
  type AppVersionStatus,
  type ProcessStatus,
} from "../../zerops/platformStatus.ts";
import type { ActivityProcess } from "../../zerops/activity/dto.ts";
import type { ZeropsCandidate } from "../../zerops/candidates.ts";

const FAILED_PROCESS_STATUSES: ReadonlySet<ProcessStatus> = new Set(["FAILED", "CANCELED"]);
const LIVE_PROCESS_STATUSES: ReadonlySet<ProcessStatus> = new Set(["PENDING", "RUNNING"]);
// A failure after the build can leave the process FINISHED and is recorded on its version.
const FAILED_VERSION_STATUSES: ReadonlySet<AppVersionStatus> = new Set([
  "BUILD_VALIDATION_FAILED",
  "BUILD_FAILED",
  "PREPARING_RUNTIME_FAILED",
  "DEPLOY_FAILED",
  "CANCELLED",
]);

export type FirstBuildState =
  | { readonly kind: "unread" }
  | { readonly kind: "none" }
  | { readonly kind: "running" }
  | { readonly kind: "failed"; readonly why: string };

/** The newest build or deploy of this service, once its project's process list answered. */
export function firstBuildState(
  processes: ReadonlyArray<ActivityProcess> | undefined,
  serviceId: string | undefined,
): FirstBuildState {
  if (processes === undefined || serviceId === undefined) return { kind: "unread" };
  const newest = processes
    .filter(
      (process) =>
        (process.actionName === "stack.build" || process.actionName === "stack.deploy") &&
        process.serviceStackIds.includes(serviceId),
    )
    .sort((left, right) => Date.parse(right.created) - Date.parse(left.created))[0];
  if (newest === undefined) return { kind: "none" };
  if (LIVE_PROCESS_STATUSES.has(newest.status)) return { kind: "running" };
  if (FAILED_PROCESS_STATUSES.has(newest.status)) {
    return {
      kind: "failed",
      why: newest.failReason ?? "Its container's first build did not finish",
    };
  }
  const version = newest.appVersion?.status;
  // An existing process with no live or failed status does not establish that no build was made.
  if (version === undefined || !FAILED_VERSION_STATUSES.has(version)) return { kind: "unread" };
  return {
    kind: "failed",
    why: newest.failReason ?? `Its container's first deploy failed: ${platformWord(version)}`,
  };
}

/** The projects whose first build needs a history read. */
export function firstBuildProjectIds(
  candidates: ReadonlyArray<Pick<ZeropsCandidate, "project" | "service">>,
): ReadonlyArray<string> {
  return candidates.flatMap((candidate) =>
    candidate.service?.status === "READY_TO_DEPLOY" ? [candidate.project.id] : [],
  );
}
