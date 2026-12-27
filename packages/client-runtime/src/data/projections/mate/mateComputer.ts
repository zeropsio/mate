import {
  candidateContainerRuns,
  projectReadsServices,
  projectStopsOrStarts,
  type ZeropsCandidate,
} from "../../../zerops/candidates.ts";
import {
  platformWord,
  projectStatusOf,
  serviceStands,
  serviceStatusOf,
  type ProjectStatus,
} from "../../../zerops/platformStatus.ts";
import type { ToldComputer } from "../../../zerops/environments/targets.ts";
import { hqMateComputersScope } from "../../families/hqMateComputers.ts";
import { placementsScope } from "../../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { scopeFreshness } from "../freshness.ts";
import { hqMateOverview } from "../hqMates.ts";
import type { MateProjectKey } from "../mateAttention.ts";
import type { MateContainerState } from "./mateState.ts";
import { zeropsContainerOf } from "./mateUp.ts";

const NONE_TOLD: Readonly<Record<string, ToldComputer>> = {};

/** The states of a Mate's project and container, and whether the container runs (`group`). */
export interface MateComputer extends Pick<ZeropsCandidate, "group"> {
  readonly project: { readonly status: ProjectStatus };
  readonly service?: MateContainerState | undefined;
}

/** Whether HQ's states of the organization's Mates' computers are current: its scope is live. */
export const hqComputersCurrent: Projection<string, boolean> = {
  name: "hqComputersCurrent",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => scopeFreshness(read, hqMateComputersScope(orgId)).live,
  equals: Object.is,
};

/** The container of a Mate's that its states go by: the one that runs, else the first. */
export const toldContainer = <Each extends { readonly status: string }>(
  containers: ReadonlyArray<Each>,
): Each | undefined =>
  containers.find(({ status }) => serviceStands(serviceStatusOf(status)) === "running") ??
  containers[0];

/**
 * HQ's states of a placed Mate's computer, current or as last told; none for a project HQ's
 * navigation does not place. HQ names no deployed version, so a Mate that ever connected to it
 * ran before: its STARTING is a start again (`startsAgain`).
 */
export function hqComputerOf(read: ProjectionReads, key: MateProjectKey): MateComputer | undefined {
  const { orgId, projectId } = key;
  if (!read.members(placementsScope(orgId)).ids.includes(projectId)) return undefined;
  const fact = read.fact("hqMateComputers", projectId);
  if (fact.kind !== "known") return undefined;
  if (!read.members(hqMateComputersScope(orgId)).ids.includes(projectId)) return undefined;
  const status = projectStatusOf(fact.value.project);
  const told = toldContainer(fact.value.containers);
  const container = told && serviceStatusOf(told.status);
  const parts = read.fact("mateParts", projectId);
  const connected =
    (parts.kind === "known" && parts.value.origin !== undefined) ||
    read.derived(hqMateOverview, key)?.identity?.serverVersion !== undefined;
  const runs =
    serviceStands(container || undefined) === "running" &&
    projectReadsServices(status) &&
    !projectStopsOrStarts(status);
  return {
    group: runs ? "ready" : "unavailable",
    project: { status },
    service: container && { status: container, ...(connected ? { startedBefore: true } : {}) },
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

/** Each container HQ names for the Mate whose own Zerops row is read, in both words. */
export function containersSaidTwice(
  read: ProjectionReads,
  projectId: string,
): ReadonlyArray<{ readonly id: string; readonly hq: string; readonly row: string }> {
  const told = read.fact("hqMateComputers", projectId);
  if (told.kind !== "known") return [];
  const said = [];
  for (const { id, status } of told.value.containers) {
    const row = read.fact("service", id);
    if (row.kind !== "known") continue;
    said.push({
      id,
      hq: platformWord(serviceStatusOf(status)),
      row: platformWord(row.value.status),
    });
  }
  return said;
}

/** The project's listing holds the container ACTIVE and without a public address: nobody opens it. */
const lacksAddress = (listed: MateComputer): boolean =>
  serviceStands(listed.service?.status) === "running" &&
  projectReadsServices(listed.project.status) &&
  !projectStopsOrStarts(listed.project.status) &&
  !candidateContainerRuns(listed);

/**
 * The states of a Mate's computer: HQ's while they are current, else the project's own Zerops
 * listing where it is read, else HQ's last. HQ knows no address switched off, so a container
 * without one in that listing does not run here either.
 */
export function mateComputerOf(
  read: ProjectionReads,
  key: MateProjectKey,
): MateComputer | undefined {
  const listed = zeropsContainerOf(read, key);
  const told = hqComputerOf(read, key);
  if (told === undefined) return listed;
  if (listed === undefined) return told;
  if (!read.derived(hqComputersCurrent, key.orgId)) return listed;
  return lacksAddress(listed) ? { ...told, group: listed.group } : told;
}
