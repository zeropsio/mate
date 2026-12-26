import type { EnvironmentId } from "@t3tools/contracts";

import {
  candidateContainerRuns,
  deriveZeropsCandidates,
  projectReadsServices,
  projectStopsOrStarts,
  type ZeropsCandidate,
} from "../../../zerops/candidates.ts";
import type { ProjectionReads } from "../../store.ts";
import type { MateProjectKey } from "../mateAttention.ts";
import { projectListingCovers, projectServices } from "../services.ts";

/**
 * `mate.connection`, the one rule of "is the Mate up": its container runs (`candidateContainerRuns`
 * — this tab's socket to it, or Zerops reports it ready while that socket is not open yet), or HQ
 * holds one of its links open. Every row, card, heading and face reads it, so a reload or an HQ
 * outage never draws a running Mate asleep on one and awake on another. Its container's states come
 * from `mateComputerOf`.
 */
export function mateAwake(
  container: Pick<ZeropsCandidate, "group"> | undefined,
  hqLinked: boolean,
): boolean {
  return (container !== undefined && candidateContainerRuns(container)) || hqLinked;
}

const NO_CONNECTIONS: ReadonlyMap<string, EnvironmentId> = new Map();

/**
 * The Mate's container as its project's own Zerops listing holds it, where that is read: the one
 * that runs, else any of the project's. A project Zerops stops, starts or deletes says so by its
 * own row.
 */
export function zeropsContainerOf(
  read: ProjectionReads,
  key: MateProjectKey,
): Pick<ZeropsCandidate, "group" | "service" | "project"> | undefined {
  const project = read.fact("project", key.projectId);
  if (project.kind !== "known") return undefined;
  const { status } = project.value;
  const services = projectListingCovers(read, key.orgId, key.projectId)
    ? read.derived(projectServices, key).services
    : projectReadsServices(status) && !projectStopsOrStarts(status)
      ? undefined
      : [];
  if (services === undefined) return undefined;
  const candidates = deriveZeropsCandidates(project.value, services, NO_CONNECTIONS);
  return candidates.find(candidateContainerRuns) ?? candidates[0];
}
