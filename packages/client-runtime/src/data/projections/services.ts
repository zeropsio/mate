/**
 * One project's services as the organization's services listing holds them: not known until that
 * listing's first baseline — or, for the route's project, its own read ahead of it — then every
 * service the project has now, each as its newest row says
 * it. An outage keeps what was read and says it is catching up. A project its owner withholds from
 * the viewer shows none of its services: the services' own leaving comes only with their next
 * change. A project this organization does not list — another's, or one not listed yet — is not
 * known here.
 *
 * @module data/projections/services
 */
import { projectsScope } from "../families/project.ts";
import { routeServicesScope, servicesScope } from "../families/service.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { scopeFreshness } from "./freshness.ts";
import type { ProjectServices, ServiceValue } from "../../zerops/projectServices.ts";
import type { ProjectKey } from "./processes.ts";

const byName = (left: ServiceValue, right: ServiceValue) =>
  left.name.localeCompare(right.name) || left.id.localeCompare(right.id);

/**
 * Whether the organization's services listing, read whole, speaks for this project: it names a
 * service of it, or the roster lists the project, so the listing was read with the project in it
 * (`adapters/zerops.ts` reads the services again with each newly listed project). A project known
 * only by its own row — a birth's project just made, which the roster's search still trails — is
 * one the listing was read without: its empty list there says nothing.
 */
export function servicesListingCovers(
  read: ProjectionReads,
  orgId: string,
  projectId: string,
): boolean {
  if (read.coverage(servicesScope(orgId)) !== "complete") return false;
  if (read.index("serviceProject", projectId).size > 0) return true;
  const roster = read.members(projectsScope(orgId));
  return roster.ids.includes(projectId) || roster.unverified.includes(projectId);
}

export const projectServices: Projection<ProjectKey, ProjectServices> = {
  name: "projectServices",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { orgId, projectId }) => {
    const { complete, ...freshness } = scopeFreshness(read, servicesScope(orgId));
    // The route's project's own read, ahead of the organization's listing, answers for it alone.
    const readAhead = read.coverage(routeServicesScope(orgId, projectId)) === "complete";
    if (!(complete && servicesListingCovers(read, orgId, projectId)) && !readAhead)
      return { services: undefined, ...freshness };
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
      if (fact.kind === "known") services.push(fact.value);
    }
    return { services: services.sort(byName), ...freshness };
  },
  equals: sameValue,
};

/** Several projects' services at once: what a surface weighing a whole app's projects reads. */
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
        projectServices.derive(read, { orgId, projectId }),
      ]),
    ),
  equals: sameValue,
};
