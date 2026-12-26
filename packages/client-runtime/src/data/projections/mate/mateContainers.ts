/**
 * One project's Mate containers, by whoever says them with the least asked:
 *
 * - the project's own listing where it is read (`ownListingNeeded`): Zerops' rows, address included;
 * - a Mate HQ places: its computer as HQ tells it, at the address HQ names the reader;
 * - a Mate that never connected (`neverLinked`): HQ knows no address of it, so its own listing,
 *   which the account holds for it (`data/mateComputers.ts`), says the containers alone;
 * - any other project: nothing is asked before it is opened (`unasked`).
 *
 * @module data/projections/mate/mateContainers
 */
import { isZcpService } from "../../../zerops/containerAddress.ts";
import { serviceStatusOf } from "../../../zerops/platformStatus.ts";
import type { ProjectContainers, ToldContainer } from "../../../zerops/projectServices.ts";
import { hqMateComputersScope } from "../../families/hqMateComputers.ts";
import { placementsScope } from "../../families/hqNavigation.ts";
import { projectServicesScope } from "../../families/service.ts";
import type { ScopeKey } from "../../model.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { scopeFreshness, scopeSlow } from "../freshness.ts";
import type { MateProjectKey } from "../mateAttention.ts";
import type { ProjectKey } from "../processes.ts";
import { projectListingCovers, projectServices } from "../services.ts";
import { hqComputerOf, hqComputersCurrent, toldContainer } from "./mateComputer.ts";

const placesMate = (read: ProjectionReads, { orgId, projectId }: MateProjectKey): boolean => {
  const placement = read.fact("placement", projectId);
  return (
    read.members(placementsScope(orgId)).ids.includes(projectId) &&
    placement.kind === "known" &&
    placement.value.mate != null
  );
};

/**
 * HQ names the containers of a Mate that never connected to it: it has a state and no address. HQ
 * tells no address either to a reader it does not let in (`person.entry`), who needs none.
 */
export function neverLinked(read: ProjectionReads, key: MateProjectKey): boolean {
  if (!placesMate(read, key) || hqComputerOf(read, key)?.service === undefined) return false;
  const placement = read.fact("placement", key.projectId);
  if (placement.kind === "known" && placement.value.person?.entry === "none") return false;
  const parts = read.fact("mateParts", key.projectId);
  return (
    parts.kind === "known" && parts.value.state !== undefined && parts.value.origin === undefined
  );
}

/** A placed Mate's containers as HQ tells them; the one its row stands for has its address. */
function toldContainers(read: ProjectionReads, key: MateProjectKey) {
  const computer = hqComputerOf(read, key);
  const fact = read.fact("hqMateComputers", key.projectId);
  if (computer === undefined || fact.kind !== "known") return undefined;
  const parts = read.fact("mateParts", key.projectId);
  const origin = parts.kind === "known" && parts.value.origin;
  const mates = toldContainer(fact.value.containers);
  return fact.value.containers.map((each): ToldContainer => {
    const own = each.id === mates?.id;
    return {
      id: each.id,
      status: serviceStatusOf(each.status),
      told: own && origin ? { origin } : {},
      ...(own && computer.service?.startedBefore === true ? { startedBefore: true } : {}),
    };
  });
}

/**
 * Whether an opened project's own listing must say its containers: HQ does not place it, is away or
 * slow, or does not say that the Mate's computer runs. While HQ's first answer is due, not yet.
 */
export const ownListingNeeded: Projection<ProjectKey, boolean> = {
  name: "ownListingNeeded",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const due = (scope: ScopeKey) => {
      const { live, reconnecting, unavailableReason } = scopeFreshness(read, scope);
      return !live && !reconnecting && unavailableReason === undefined && !scopeSlow(read, scope);
    };
    const placements = placementsScope(key.orgId);
    if (!placesMate(read, key)) return read.coverage(placements) === "complete" || !due(placements);
    const computers = hqMateComputersScope(key.orgId);
    if (!read.derived(hqComputersCurrent, key.orgId)) return !due(computers);
    return neverLinked(read, key) || hqComputerOf(read, key)?.group !== "ready";
  },
  equals: Object.is,
};

export const projectContainers: Projection<ProjectKey, ProjectContainers> = {
  name: "projectContainers",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const own = read.derived(projectServices, key);
    if (own.services !== undefined) return { ...own, services: own.services.filter(isZcpService) };
    if (projectListingCovers(read, key.orgId, key.projectId)) return own;
    if (placesMate(read, key)) {
      if (neverLinked(read, key)) return own;
      const { complete: _complete, ...freshness } = scopeFreshness(
        read,
        hqMateComputersScope(key.orgId),
      );
      return { services: toldContainers(read, key), ...freshness };
    }
    const placements = placementsScope(key.orgId);
    const answered =
      read.coverage(placements) === "complete" || read.phase(placements) === "refused";
    const asked = read.stream(projectServicesScope(key.orgId, key.projectId)).demanded;
    return answered && !asked && own.unavailableReason === undefined
      ? { ...own, unasked: true }
      : own;
  },
  equals: sameValue,
};

/** Several projects' Mate containers at once: what a fold of every project's candidates reads. */
export const projectsContainers: Projection<
  { readonly orgId: string; readonly projectIds: ReadonlyArray<string> },
  Readonly<Record<string, ProjectContainers>>
> = {
  name: "projectsContainers",
  keyOf: ({ orgId, projectIds }) => `${orgId}/${projectIds.join(",")}`,
  derive: (read, { orgId, projectIds }) =>
    Object.fromEntries(
      projectIds.map((projectId) => [
        projectId,
        read.derived(projectContainers, { orgId, projectId }),
      ]),
    ),
  equals: sameValue,
};
