/**
 * One project's services: every kind as the project's own listing holds them (`projectServices`,
 * held while a screen draws them), and its Mate containers as the organization's listing holds
 * them (`projectContainers`, what the Mate listing reads). Not known until that listing's first
 * baseline — or, for the route's project, its own read ahead of it — then every service the project
 * has now, each as its newest row says it. An outage keeps what was read and says it is catching up. A project its owner withholds from
 * the viewer shows none of its services: the services' own leaving comes only with their next
 * change. A project this organization does not list — another's, or one not listed yet — is not
 * known here.
 *
 * @module data/projections/services
 */
import { projectsScope } from "../families/project.ts";
import type { DetailDemand } from "../demand.ts";
import {
  PROJECT_SERVICES,
  PROJECTS_SERVICES,
  projectServicesScope,
  projectsServicesPrefix,
  projectsServicesScope,
  routeServicesScope,
  servicesScope,
} from "../families/service.ts";
import { linkKeys } from "../model.ts";
import { isZcpService } from "../../zerops/containerAddress.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { scopeFreshness } from "./freshness.ts";
import type { ProjectServices, ServiceValue } from "../../zerops/projectServices.ts";
import type { ProjectKey } from "./processes.ts";

const byName = (left: ServiceValue, right: ServiceValue) =>
  left.name.localeCompare(right.name) || left.id.localeCompare(right.id);

/**
 * Whether the organization's services listing — its Mate containers — read whole, speaks for this
 * project's containers: it names a service of the project, or the roster's search lists the
 * project, so the listing was read with the project in it (`adapters/zerops.ts` reads the services
 * again with each project the search newly lists). For any other project an empty list there says
 * nothing: one known only by its own row (a birth's project just made), or one that only the
 * plain first read lists (`unsearched`), because both searches trail Zerops.
 */
export function servicesListingCovers(
  read: ProjectionReads,
  orgId: string,
  projectId: string,
): boolean {
  if (read.coverage(servicesScope(orgId)) !== "complete") return false;
  if (read.index("serviceProject", projectId).size > 0) return true;
  const roster = read.members(projectsScope(orgId));
  if (roster.unsearched.includes(projectId)) return false;
  return roster.ids.includes(projectId) || roster.unverified.includes(projectId);
}

/** How far the project's own listing answered, or a set's that answered for it (`covering`). */
export const projectServicesCoverage = (read: ProjectionReads, orgId: string, projectId: string) =>
  read.covering(projectsServicesPrefix(orgId), projectId) !== null
    ? "complete"
    : read.coverage(projectServicesScope(orgId, projectId));

/** Whether the project's own listing, or the route's read ahead of it, holds all its services. */
function projectListingCovers(read: ProjectionReads, orgId: string, projectId: string) {
  return (
    projectServicesCoverage(read, orgId, projectId) === "complete" ||
    read.coverage(routeServicesScope(orgId, projectId)) === "complete"
  );
}

function servicesOf(
  read: ProjectionReads,
  { orgId, projectId }: ProjectKey,
  covered: boolean,
  freshness: Omit<ProjectServices, "services">,
  keep: (service: ServiceValue) => boolean,
): ProjectServices {
  if (!covered) return { services: undefined, ...freshness };
  const project = read.fact("project", projectId);
  if (project.kind === "withheld" && project.reason === "denied")
    return { services: undefined, ...freshness, unavailableReason: "forbidden" };
  // Only a project this organization lists has its services here: another organization's, or
  // one not listed yet, is not known — never an empty list.
  if (project.kind !== "known" || project.value.clientId !== orgId)
    return { services: undefined, ...freshness };
  const services: ServiceValue[] = [];
  for (const id of read.index("serviceProject", projectId)) {
    const fact = read.fact("service", id);
    if (fact.kind === "known" && keep(fact.value)) services.push(fact.value);
  }
  return { services: services.sort(byName), ...freshness };
}

const everyService = () => true;

/** Every service of one project: known once its own listing, or the route's read ahead, is whole. */
export const projectServices: Projection<ProjectKey, ProjectServices> = {
  name: "projectServices",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const own = projectServicesScope(key.orgId, key.projectId);
    // Read with other projects in one listing, that listing says how fresh it is.
    const set =
      read.coverage(own) === "complete"
        ? null
        : read.covering(projectsServicesPrefix(key.orgId), key.projectId);
    const { complete: _complete, ...freshness } = scopeFreshness(read, set ?? own);
    return servicesOf(
      read,
      key,
      projectListingCovers(read, key.orgId, key.projectId),
      freshness,
      everyService,
    );
  },
  equals: sameValue,
};

/** One project's Mate containers: what the organization's listing, or the project's own, holds. */
export const projectContainers: Projection<ProjectKey, ProjectServices> = {
  name: "projectContainers",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const { complete, ...freshness } = scopeFreshness(read, servicesScope(key.orgId));
    const covered =
      (complete && servicesListingCovers(read, key.orgId, key.projectId)) ||
      projectListingCovers(read, key.orgId, key.projectId);
    return servicesOf(read, key, covered, freshness, isZcpService);
  },
  equals: sameValue,
};

/** Whether the set's listing was refused to the viewer alone, its link up. */
const setRefused = (read: ProjectionReads, orgId: string, projectIds: ReadonlyArray<string>) =>
  read.phase(projectsServicesScope(orgId, projectIds)) === "refused" &&
  read.phase(linkKeys.zerops(orgId)) !== "refused";

/**
 * Several projects' services at once, their ids sorted: what a surface drawing them all reads, as
 * one listing of the whole set; one project, or refused, each project's own. Every reader of one of them reads it
 * from that listing too (`projectListingCovers`).
 */
export const projectsServices: Projection<
  { readonly orgId: string; readonly projectIds: ReadonlyArray<string> },
  Readonly<Record<string, ProjectServices>>
> = {
  name: "projectsServices",
  keyOf: ({ orgId, projectIds }) => `${orgId}/${projectIds.join(",")}`,
  derive: (read, { orgId, projectIds }) =>
    Object.fromEntries(
      projectIds.map((projectId) => [
        projectId,
        read.derived(projectServices, { orgId, projectId }),
      ]),
    ),
  equals: sameValue,
  demand: (read, { orgId, projectIds }): ReadonlyArray<DetailDemand> => {
    if (projectIds.length === 0) return [];
    // A set of one is its project's own listing, which a reader of that project alone asks too.
    if (projectIds.length === 1 || setRefused(read, orgId, projectIds))
      return projectIds.map((ownerId) => ({
        family: "service",
        listing: PROJECT_SERVICES,
        ownerId,
      }));
    return [{ family: "service", listing: PROJECTS_SERVICES, ownerId: projectIds.join(",") }];
  },
};

/** Several projects' Mate containers at once: what a fold of every project's candidates reads. */
export const projectsContainers: Projection<
  { readonly orgId: string; readonly projectIds: ReadonlyArray<string> },
  Readonly<Record<string, ProjectServices>>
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
