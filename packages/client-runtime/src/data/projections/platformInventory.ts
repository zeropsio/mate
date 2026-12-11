/** The visible inventory from retained platform facts, with access applied at the read. */
import type { ZeropsOrganization } from "../../zerops/api/account.ts";
import { organizationProjects } from "./projects.ts";
import { platformAccess } from "./platformAccess.ts";
import { sameValue } from "./equal.ts";
import type { Projection } from "../store.ts";
import { linkKeys } from "../model.ts";
import { projectsScope } from "../families/project.ts";
import type { ProjectValue } from "../families/project.ts";
import { streamTrouble } from "../streamMachine.ts";
import { scopeFreshness } from "./freshness.ts";

interface PlatformInventory {
  readonly projects: ReadonlyArray<ProjectValue>;
  readonly denied: ReadonlyArray<string>;
  readonly deleted: ReadonlyArray<string>;
  readonly read: "unread" | "reading" | "read";
  readonly failure: string | null;
}

export interface InventoryStatus {
  readonly live: boolean;
  readonly trouble: "retrying" | "refused" | null;
}

/** Connection status for the account line, independent of project contents and access. */
export const inventoryStatus: Projection<string, InventoryStatus> = {
  name: "inventoryStatus",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const scope = projectsScope(orgId);
    const { live, unavailableReason } = scopeFreshness(read, scope);
    // A failed attempt inside its grace is a blink, unsaid.
    const link = streamTrouble(read.stream(linkKeys.zerops(orgId)));
    const roster = streamTrouble(read.stream(scope));
    const trouble =
      unavailableReason !== undefined || link === "stopped" || roster === "stopped"
        ? "refused"
        : link === "retrying" || roster === "retrying"
          ? "retrying"
          : null;
    return { live, trouble };
  },
  equals: sameValue,
};

export const platformInventory: Projection<
  { readonly orgId: string; readonly viewer: ZeropsOrganization | undefined },
  PlatformInventory
> = {
  name: "platformInventory",
  keyOf: (key) => JSON.stringify(key),
  derive: (read, { orgId, viewer }) => {
    const roster = read.derived(organizationProjects, orgId);
    const denied = new Set<string>();
    const deleted = new Set<string>();
    for (const projectId of read.members(projectsScope(orgId)).excluded) {
      const access = read.derived(platformAccess, { orgId, viewer, projectId });
      if (access.kind === "denied" || access.kind === "deleted") denied.add(projectId);
      if (access.kind === "deleted") deleted.add(projectId);
    }
    const projects = roster.projects.filter((project) => {
      const access = read.derived(platformAccess, { orgId, viewer, projectId: project.id });
      if (access.kind === "denied" || access.kind === "deleted") {
        denied.add(project.id);
        if (access.kind === "deleted") deleted.add(project.id);
        return false;
      }
      return access.kind === "allowed";
    });
    return {
      projects,
      denied: [...denied],
      deleted: [...deleted],
      read: roster.read,
      failure: roster.unavailableReason === undefined ? null : "Zerops isn't answering.",
    };
  },
  equals: sameValue,
};
