import {
  candidateContainerRuns,
  containerComing,
  projectReadsServices,
  projectStopsOrStarts,
  type ZeropsCandidate,
} from "../../../zerops/candidates.ts";
import { PROJECT_GOING_STATUSES } from "../../../zerops/mateEnvironments.ts";
import {
  projectStatusOf,
  serviceStatusOf,
  type ProjectStatus,
  type ServiceStatus,
} from "../../../zerops/platformStatus.ts";
import type { ToldComputer } from "../../../zerops/environments/targets.ts";
import { hqMateComputersScope } from "../../families/hqMateComputers.ts";
import { placementsScope } from "../../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { scopeFreshness } from "../freshness.ts";
import { hqMateOverview } from "../hqMates.ts";
import type { MateProjectKey } from "../mateAttention.ts";
import { mateStopStanding } from "./mateState.ts";
import { zeropsContainerOf } from "./mateUp.ts";

const NONE_TOLD: Readonly<Record<string, ToldComputer>> = {};

/** The states of a Mate's project and container, and whether the container runs (`group`). */
export interface MateComputer extends Pick<ZeropsCandidate, "group"> {
  readonly project: { readonly status: ProjectStatus };
  readonly service?:
    | { readonly status: ServiceStatus; readonly activeAppVersion?: unknown }
    | undefined;
}

/** Whether HQ's states of the organization's Mates' computers are current: its scope is live. */
export const hqComputersCurrent: Projection<string, boolean> = {
  name: "hqComputersCurrent",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => scopeFreshness(read, hqMateComputersScope(orgId)).live,
  equals: Object.is,
};

/**
 * HQ's states of a placed Mate's computer, current or as last told; none for a project HQ's
 * navigation does not place. HQ names no deployed version, so a Mate HQ has heard counts as
 * deployed: its STARTING is a start again (`startsAgain`).
 */
export function hqComputerOf(read: ProjectionReads, key: MateProjectKey): MateComputer | undefined {
  const { orgId, projectId } = key;
  if (!read.members(placementsScope(orgId)).ids.includes(projectId)) return undefined;
  const fact = read.fact("hqMateComputers", projectId);
  if (fact.kind !== "known") return undefined;
  if (!read.members(hqMateComputersScope(orgId)).ids.includes(projectId)) return undefined;
  const status = projectStatusOf(fact.value.project);
  const containers = fact.value.containers.map((each) => serviceStatusOf(each.status));
  const container = containers.find((each) => each === "ACTIVE") ?? containers[0];
  const heard = read.derived(hqMateOverview, key)?.identity?.serverVersion;
  const runs =
    container === "ACTIVE" && projectReadsServices(status) && !projectStopsOrStarts(status);
  return {
    group: runs ? "ready" : "unavailable",
    project: { status },
    service: container && { status: container, activeAppVersion: heard ?? null },
  };
}

/** HQ's states of the organization's Mates' computers by project; none while they are not current. */
export const hqToldComputers: Projection<string, Readonly<Record<string, ToldComputer>>> = {
  name: "hqToldComputers",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    if (!read.derived(hqComputersCurrent, orgId)) return NONE_TOLD;
    const placed = new Set(read.members(placementsScope(orgId)).ids);
    return Object.fromEntries(
      read.members(hqMateComputersScope(orgId)).ids.flatMap((projectId) => {
        // HQ may take a Mate from a person before it says so of its computer.
        if (!placed.has(projectId)) return [];
        const fact = read.fact("hqMateComputers", projectId);
        if (fact.kind !== "known") return [];
        return [
          [
            projectId,
            {
              project: projectStatusOf(fact.value.project),
              containers: fact.value.containers.map(({ id, status }) => ({
                id,
                status: serviceStatusOf(status),
              })),
            },
          ] as const,
        ];
      }),
    );
  },
  equals: sameValue,
};

/** Whether one of the services is a container HQ names for the Mate, or HQ names none to tell by. */
export function hqMayNameContainer(
  read: ProjectionReads,
  projectId: string,
  serviceIds: ReadonlyArray<string>,
): boolean {
  const told = read.fact("hqMateComputers", projectId);
  if (told.kind !== "known" || told.value.containers.length === 0) return true;
  return told.value.containers.some(({ id }) => serviceIds.includes(id));
}

/** Zerops' list holds the container ACTIVE and without a public address: nobody opens it. */
const lacksAddress = (listed: MateComputer): boolean =>
  listed.service?.status === "ACTIVE" &&
  projectReadsServices(listed.project.status) &&
  !projectStopsOrStarts(listed.project.status) &&
  !candidateContainerRuns(listed);

/**
 * The states of a Mate's computer: HQ's while they are current, else Zerops' list, else HQ's last.
 * HQ names no address, so a container without one in Zerops' list does not run here either.
 */
export function mateComputerOf(
  read: ProjectionReads,
  key: MateProjectKey,
): MateComputer | undefined {
  const listed = zeropsContainerOf(read, key.projectId);
  const told = hqComputerOf(read, key);
  if (told === undefined) return listed;
  if (listed === undefined) return told;
  if (!read.derived(hqComputersCurrent, key.orgId)) return listed;
  return lacksAddress(listed) ? { ...told, group: listed.group } : told;
}

/** One word for a computer's states, to compare two sources by; `unlisted` for a source without it. */
export function computerWord(computer: MateComputer | undefined): string {
  if (computer === undefined) return "unlisted";
  if (PROJECT_GOING_STATUSES.has(computer.project.status)) return "deleting";
  const stop = mateStopStanding(computer);
  if (stop !== undefined) return stop;
  if (candidateContainerRuns(computer)) return "running";
  if (computer.service === undefined) return "none";
  if (lacksAddress(computer)) return "no-address";
  return containerComing(computer.service.status) ? "coming" : "other";
}
