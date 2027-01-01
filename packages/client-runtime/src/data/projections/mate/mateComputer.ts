import {
  candidateContainerRuns,
  deriveZeropsCandidates,
  projectReadsServices,
  projectStopsOrStarts,
  type ZeropsCandidate,
} from "../../../zerops/candidates.ts";
import type { EnvironmentId } from "@t3tools/contracts";
import {
  projectStatusOf,
  serviceStands,
  serviceStatusOf,
  type ProjectStatus,
} from "../../../zerops/platformStatus.ts";
import { placementsScope } from "../../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { hqMateLink, hqMatePresence } from "../hqMates.ts";
import { navigationLive, type MateProjectKey } from "../mateAttention.ts";
import { linkStands, placedMate, projectContainers } from "./mateContainers.ts";
import type { MateContainerState } from "./mateState.ts";

/** The states of a Mate's project and container, and whether the container runs (`group`). */
export interface MateComputer extends Pick<ZeropsCandidate, "group" | "missingContainer"> {
  readonly project: { readonly status: ProjectStatus };
  readonly service?: MateContainerState | undefined;
}

const NO_CONNECTIONS: ReadonlyMap<string, EnvironmentId> = new Map();

/**
 * The Mate's container as the reader's own reading of Zerops says it (`projectContainers`): the one
 * that runs, else the first. A project Zerops stops, starts or deletes says so by its own row.
 * `current`: its source still follows it.
 */
export function ownComputer(
  read: ProjectionReads,
  key: MateProjectKey,
): { readonly computer: ZeropsCandidate; readonly current: boolean } | undefined {
  const project = read.fact("project", key.projectId);
  if (project.kind !== "known") return undefined;
  const { status } = project.value;
  const containers = read.derived(projectContainers, key);
  const services =
    containers.services ??
    (projectReadsServices(status) && !projectStopsOrStarts(status) ? undefined : []);
  if (services === undefined) return undefined;
  const candidates = deriveZeropsCandidates(project.value, services, NO_CONNECTIONS);
  const computer = candidates.find(candidateContainerRuns) ?? candidates[0];
  if (computer === undefined) return undefined;
  return {
    computer,
    current:
      computer.service !== undefined || computer.missingContainer === true
        ? containers.live
        : read.phase(project.scope) === "live",
  };
}

/** The states of a Mate's computer. One HQ holds a link of runs, though nothing read its row. */
export function mateComputerOf(
  read: ProjectionReads,
  key: MateProjectKey,
): MateComputer | undefined {
  const own = ownComputer(read, key);
  if (own !== undefined) return own.computer;
  if (placedMate(read, key) === undefined || !linkStands(read.derived(hqMateLink, key)))
    return undefined;
  return {
    group: "ready",
    project: { status: projectStatusOf("ACTIVE") },
    service: { status: serviceStatusOf("ACTIVE") },
  };
}

/**
 * Whether HQ's last word on the Mate's link still counts beside its computer: HQ says it now, or
 * the person's own reading of the computer is no newer.
 */
const linkCounts = (read: ProjectionReads, key: MateProjectKey): boolean =>
  read.derived(navigationLive, key.orgId) || ownComputer(read, key)?.current !== true;

/** HQ's link of the Mate (`hqMateLink`), `null` once the computer's own reading outlived it. */
export const mateLinkNow = (read: ProjectionReads, key: MateProjectKey) =>
  linkCounts(read, key) ? read.derived(hqMateLink, key) : null;

/** Whether HQ holds one of the Mate's links open, by a word that still counts. */
export const mateLinkedNow = (read: ProjectionReads, key: MateProjectKey): boolean =>
  read.derived(hqMatePresence, key)?.online === true && linkCounts(read, key);

const NO_VERBS: ReadonlyArray<string> = [];
const VERBS: ReadonlyArray<string> = ["restart", "stop"];

/** The verbs each placed Mate's container takes as it stands (`restart`, `stop`), by project. */
export const mateContainerVerbs: Projection<
  string,
  Readonly<Record<string, ReadonlyArray<string>>>
> = {
  name: "mateContainerVerbs",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    Object.fromEntries(
      read.members(placementsScope(orgId)).ids.flatMap((projectId) => {
        const key = { orgId, projectId };
        if (placedMate(read, key) === undefined) return [];
        const computer = mateComputerOf(read, key);
        const stands = serviceStands(computer?.service?.status);
        const takes =
          computer?.project.status === "ACTIVE" && (stands === "running" || stands === "failed");
        return [[projectId, takes ? VERBS : NO_VERBS] as const];
      }),
    ),
  equals: sameValue,
};
