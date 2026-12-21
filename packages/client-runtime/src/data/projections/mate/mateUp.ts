import type { EnvironmentId } from "@t3tools/contracts";

import {
  candidateContainerRuns,
  deriveZeropsCandidates,
  type ZeropsCandidate,
} from "../../../zerops/candidates.ts";
import type { ZeropsService } from "../../../zerops/api/service.ts";
import type { ProjectionReads } from "../../store.ts";

/**
 * `mate.connection`, the one rule of "is the Mate up": its container runs (`candidateContainerRuns`
 * — this tab's socket to it, or Zerops reports it ready while that socket is not open yet), or HQ
 * holds one of its links open. Every row, card, heading and face reads it, so a reload or an HQ
 * outage never draws a running Mate asleep on one and awake on another. A Mate the reader's Zerops
 * roster does not list is up only by HQ's word.
 */
export function mateAwake(
  container: Pick<ZeropsCandidate, "group"> | undefined,
  hqLinked: boolean,
): boolean {
  return (container !== undefined && candidateContainerRuns(container)) || hqLinked;
}

const NO_CONNECTIONS: ReadonlyMap<string, EnvironmentId> = new Map();

/**
 * The Mate's container as the organization's Zerops listing holds it: the one that runs, else any
 * of the project's; none while Zerops lists no such project to the reader.
 */
export function zeropsContainerOf(
  read: ProjectionReads,
  projectId: string,
):
  | Pick<
      ZeropsCandidate,
      "group" | "service" | "project" | "projectGone" | "creationFailed" | "missingContainer"
    >
  | undefined {
  const project = read.fact("project", projectId);
  if (project.kind !== "known") return undefined;
  const services: ZeropsService[] = [];
  for (const id of read.index("serviceProject", projectId)) {
    const service = read.fact("service", id);
    if (service.kind === "known") services.push(service.value);
  }
  const candidates = deriveZeropsCandidates(project.value, services, NO_CONNECTIONS);
  return candidates.find(candidateContainerRuns) ?? candidates[0];
}
