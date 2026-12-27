import {
  platformWord,
  type AppVersionStatus,
  type ProcessStatus,
} from "../../zerops/platformStatus.ts";
import type { ZeropsCandidate } from "../../zerops/candidates.ts";
import type { HistoryEvidence } from "../../zerops/projectProcesses.ts";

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

const build = Symbol();
const known = <K extends string>(kind: K) => ({ kind, [build]: kind }) as const;
type Build<K extends string> = ReturnType<typeof known<K>>;

export type FirstBuildState =
  | { readonly kind: "unread" }
  | Build<"none">
  | Build<"running">
  | (Build<"failed"> & { readonly why: string });

/**
 * The newest build or deploy of this service. A row alone tells of one; only a history whole since
 * the service was created rules one out.
 */
export function firstBuildState(
  history: HistoryEvidence | undefined,
  service: { readonly id?: string; readonly created?: string | undefined } | null | undefined,
): FirstBuildState {
  const serviceId = service?.id;
  if (history === undefined || serviceId === undefined) return { kind: "unread" };
  const newest = history.processes
    .filter(
      (process) =>
        (process.actionName === "stack.build" || process.actionName === "stack.deploy") &&
        process.serviceStackIds.includes(serviceId),
    )
    .sort((left, right) => Date.parse(right.created) - Date.parse(left.created))[0];
  if (newest === undefined)
    return ruledOut(history, service?.created) ? known("none") : { kind: "unread" };
  if (LIVE_PROCESS_STATUSES.has(newest.status)) return known("running");
  if (FAILED_PROCESS_STATUSES.has(newest.status)) {
    return {
      ...known("failed"),
      why: newest.failReason ?? "Its container's first build did not finish",
    };
  }
  const version = newest.appVersion?.status;
  // An existing process with no live or failed status does not establish that no build was made.
  if (version === undefined || !FAILED_VERSION_STATUSES.has(version)) return { kind: "unread" };
  return {
    ...known("failed"),
    why: newest.failReason ?? `Its container's first deploy failed: ${platformWord(version)}`,
  };
}

function ruledOut({ wholeSince }: HistoryEvidence, created: string | undefined): boolean {
  if (wholeSince === null) return false;
  return wholeSince === -Infinity || wholeSince <= Date.parse(created ?? "");
}

/** The projects whose first build needs a history read. */
export function firstBuildProjectIds(
  candidates: ReadonlyArray<Pick<ZeropsCandidate, "project" | "service">>,
): ReadonlyArray<string> {
  return candidates.flatMap((candidate) =>
    candidate.service?.status === "READY_TO_DEPLOY" ? [candidate.project.id] : [],
  );
}
