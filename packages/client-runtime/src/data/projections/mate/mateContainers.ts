/**
 * One project's Mate containers, by whoever says them with the least asked:
 *
 * - the project's own listing where it is read (`ownListingNeeded`): Zerops' rows, address included;
 * - a placed Mate whose link stands: it runs, at the address HQ names the reader, and nothing is asked;
 * - a placed Mate whose link is down: the container HQ knows it by, read from Zerops by its id under
 *   the person's own right (`ownReadNeeded`, held by `data/mateComputers.ts`);
 * - one with no such container, or whose container is gone: its project's own listing;
 * - any other project: nothing is asked before it is opened (`unasked`).
 *
 * @module data/projections/mate/mateContainers
 */
import { containerComing } from "../../../zerops/candidates.ts";
import { isZcpService } from "../../../zerops/containerAddress.ts";
import type { HqPresence } from "../../../zerops/environments/containerMachine.ts";
import { serviceStands, serviceStatusOf } from "../../../zerops/platformStatus.ts";
import type {
  ProjectContainers,
  ServiceValue,
  ToldContainer,
} from "../../../zerops/projectServices.ts";
import type { DetailDemand } from "../../demand.ts";
import { placementsScope } from "../../families/hqNavigation.ts";
import {
  projectServicesDemand,
  projectServicesScope,
  projectsServicesPrefix,
  serviceDemand,
  serviceScope,
} from "../../families/service.ts";
import type { ScopeKey } from "../../model.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { scopeFreshness, scopeSlow } from "../freshness.ts";
import { hqMateLink } from "../hqMates.ts";
import { navigationLive, type MateProjectKey } from "../mateAttention.ts";
import type { ProjectKey } from "../processes.ts";
import { projectServices } from "../services.ts";

/** The Mate HQ places in the project for the reader, and what the reader may enter of it. */
export function placedMate(read: ProjectionReads, { orgId, projectId }: MateProjectKey) {
  if (!read.members(placementsScope(orgId)).ids.includes(projectId)) return undefined;
  const placement = read.fact("placement", projectId);
  if (placement.kind !== "known" || placement.value.mate == null) return undefined;
  return {
    serviceId: placement.value.mate.serviceId ?? undefined,
    entry: placement.value.person?.entry,
  };
}

/** HQ holds the Mate's link, or its place while the Mate itself restarts: its computer runs. */
export const linkStands = (link: HqPresence | null): boolean =>
  link === "live" || link === "updating" || link === "restarting";

/**
 * A Mate that never connected: HQ names no address of it. HQ tells none either to a reader it does
 * not let in (`person.entry`), who needs none.
 */
export function neverLinked(read: ProjectionReads, key: MateProjectKey): boolean {
  const mate = placedMate(read, key);
  if (mate === undefined || mate.entry === "none") return false;
  const parts = read.fact("mateParts", key.projectId);
  return (
    parts.kind === "known" &&
    parts.value.state !== undefined &&
    parts.value.origin === undefined &&
    !linkStands(read.derived(hqMateLink, key))
  );
}

/** The one read that says a placed Mate's computer: its container by its id, else its project's listing. */
export function computerRead(read: ProjectionReads, key: MateProjectKey): DetailDemand | null {
  const mate = placedMate(read, key);
  if (mate === undefined) return null;
  if (
    mate.serviceId === undefined ||
    neverLinked(read, key) ||
    // Zerops said that container is gone; only the whole listing says whether another stands.
    read.fact("service", mate.serviceId).kind === "deleted"
  )
    return projectServicesDemand(key.projectId);
  const set = read.covering(projectsServicesPrefix(key.orgId), key.projectId);
  const listed =
    read.stream(projectServicesScope(key.orgId, key.projectId)).demanded ||
    (set !== null && read.stream(set).demanded);
  return listed ? null : serviceDemand(mate.serviceId);
}

/** HQ names a computer of the placed Mate that Zerops' own answer no longer has. */
export function computerGone(read: ProjectionReads, key: MateProjectKey): boolean {
  const serviceId = placedMate(read, key)?.serviceId;
  if (serviceId === undefined || linkStands(read.derived(hqMateLink, key))) return false;
  if (read.fact("service", serviceId).kind === "deleted") return true;
  const { services, live } = read.derived(projectServices, key);
  return live && services !== undefined && !services.some(({ id }) => id === serviceId);
}

/** `computerRead` where HQ's word does not say that the computer runs. */
export function ownReadNeeded(read: ProjectionReads, key: MateProjectKey): DetailDemand | null {
  const link = read.derived(hqMateLink, key);
  // No link read, and HQ not heard: nothing says yet that the Mate is away.
  if (linkStands(link) || (link === null && !read.derived(navigationLive, key.orgId))) return null;
  return computerRead(read, key);
}

/**
 * Whether an opened project's own listing must say its containers: HQ does not place it, is away or
 * slow, or does not say that the Mate's computer runs. While HQ's first answer is due, not yet.
 */
export const ownListingNeeded: Projection<ProjectKey, boolean> = {
  name: "ownListingNeeded",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const placements = placementsScope(key.orgId);
    const due = (scope: ScopeKey) => {
      const { live, reconnecting, unavailableReason } = scopeFreshness(read, scope);
      return !live && !reconnecting && unavailableReason === undefined && !scopeSlow(read, scope);
    };
    if (placedMate(read, key) === undefined)
      return read.coverage(placements) === "complete" || !due(placements);
    if (!read.derived(navigationLive, key.orgId)) return !due(placements);
    if (!linkStands(read.derived(hqMateLink, key))) return true;
    const { services } = read.derived(projectContainers, key);
    return (
      services !== undefined && !services.some(({ status }) => serviceStands(status) === "running")
    );
  },
  equals: Object.is,
};

/** A placed Mate's containers. */
function placedContainers(
  read: ProjectionReads,
  key: ProjectKey,
  serviceId: string | undefined,
  own: ProjectContainers,
): ProjectContainers {
  const link = read.derived(hqMateLink, key);
  // A live link outlives a row nothing follows any more, and is heard before Zerops' push of a start.
  const linked =
    (followed: boolean) =>
    (row: ServiceValue | ToldContainer): ServiceValue | ToldContainer =>
      row.id === serviceId &&
      link === "live" &&
      (!followed || (read.derived(navigationLive, key.orgId) && containerComing(row.status)))
        ? { ...row, status: serviceStatusOf("ACTIVE") }
        : row;
  if (own.services !== undefined && own.live)
    return { ...own, services: own.services.map(linked(true)) };
  const project = read.fact("project", key.projectId);
  if (project.kind === "withheld" && project.reason === "denied")
    return { ...own, services: undefined, unavailableReason: "forbidden" };
  if (serviceId !== undefined) {
    const fact = read.fact("service", serviceId);
    const { complete: _complete, ...member } = scopeFreshness(
      read,
      serviceScope(key.orgId, serviceId),
    );
    if (fact.kind === "known" && fact.value.projectId === key.projectId)
      return member.live || own.services === undefined
        ? { ...member, services: [linked(member.live)(fact.value)] }
        : { ...own, services: own.services.map(linked(false)) };
    if (linkStands(link)) {
      const { complete: _whole, ...said } = scopeFreshness(read, placementsScope(key.orgId));
      const parts = read.fact("mateParts", key.projectId);
      const told =
        parts.kind === "known" && parts.value.origin !== undefined
          ? { origin: parts.value.origin }
          : {};
      return {
        ...said,
        services: [
          {
            id: serviceId,
            status: serviceStatusOf("ACTIVE"),
            told,
          },
        ],
      };
    }
    if (own.services === undefined && fact.kind !== "deleted" && !neverLinked(read, key))
      return { ...member, services: undefined };
  }
  return own;
}

export const projectContainers: Projection<ProjectKey, ProjectContainers> = {
  name: "projectContainers",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const { services, ...freshness } = read.derived(projectServices, key);
    const listed = services?.filter(isZcpService);
    const listing = read.stream(projectServicesScope(key.orgId, key.projectId));
    // A listing let go says nothing of what came after it: it is no proof that none is there.
    const own: ProjectContainers = {
      ...freshness,
      services: listed?.length === 0 && !freshness.live && !listing.demanded ? undefined : listed,
    };
    const mate = placedMate(read, key);
    if (mate !== undefined) return placedContainers(read, key, mate.serviceId, own);
    if (listed !== undefined) return { ...own, services: listed };
    const placements = placementsScope(key.orgId);
    const answered =
      read.coverage(placements) === "complete" || read.phase(placements) === "refused";
    return answered && !listing.demanded && own.unavailableReason === undefined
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
