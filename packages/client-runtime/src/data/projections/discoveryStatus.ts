/** Complete source coverage earns a negative listing. Ending an attempt or patience does not. */
import { placementsScope } from "../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { organizationProjects } from "./projects.ts";
import { hqNavigation } from "./hqNavigation.ts";
import { hqMateLink } from "./hqMates.ts";
import { linkStands, placedMate, projectContainers } from "./mate/mateContainers.ts";
import { mateLinks } from "./mateLinks.ts";
import { sameValue } from "./equal.ts";
export type DiscoveryStatus = "complete" | "incomplete" | "unavailable";

/** Whether a placed Mate whose link is down waits for its computer's own read to answer. */
const computerUnread = (read: ProjectionReads, orgId: string): boolean =>
  read.members(placementsScope(orgId)).ids.some((projectId) => {
    const key = { orgId, projectId };
    if (placedMate(read, key) === undefined || linkStands(read.derived(hqMateLink, key)))
      return false;
    const { services, unavailableReason } = read.derived(projectContainers, key);
    return services === undefined && unavailableReason === undefined;
  });

export const discoveryStatus: Projection<string, DiscoveryStatus> = {
  name: "discoveryStatus",
  keyOf: (orgId) => orgId,
  equals: sameValue,
  derive: (read, orgId) => {
    const projects = read.derived(organizationProjects, orgId);
    const hq = read.derived(hqNavigation, orgId);
    if (projects.unavailableReason !== undefined || hq.refusal !== null || hq.updateRequired)
      return "unavailable";
    if (
      !projects.complete ||
      hq.read !== "read" ||
      hq.structure === null ||
      computerUnread(read, orgId)
    )
      return "incomplete";
    for (const target of read.derived(mateLinks, null).targets.values()) {
      if (target.orgId !== orgId || !target.environment.guards.want) continue;
      const credential = target.environment.credential;
      if (credential.kind === "held" && credential.installed) continue;
      if (
        credential.kind === "refused" ||
        credential.kind === "backoff" ||
        credential.kind === "retired"
      )
        return "unavailable";
      return "incomplete";
    }
    return "complete";
  },
};
