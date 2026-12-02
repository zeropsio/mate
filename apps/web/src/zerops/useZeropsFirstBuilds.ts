/**
 * Hold the process history for each listed Mate whose container waits for its first build.
 *
 * A container waiting for its first build (`READY_TO_DEPLOY`) looks the same from its status
 * whether the build is queued, slow or failed: only the build's own process tells. Its project's
 * activity and process history are read while such a container is listed. Arrival takes the
 * history and its read state together.
 */
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import { useMemo } from "react";

import { useProjectsProcesses } from "./activity/useProjectsProcesses";
import { firstBuildProjectIds } from "@t3tools/client-runtime/data";

export function useZeropsFirstBuilds(candidates: ReadonlyArray<ZeropsCandidate>) {
  const projectIds = useMemo(() => firstBuildProjectIds(candidates), [candidates]);
  return useProjectsProcesses(projectIds);
}
