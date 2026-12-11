/** The inventory's presentation join: platform access, HQ placement and Mate labels. */
import type { ZeropsProject } from "../../zerops/api/project.ts";
import type { ZeropsOrganization } from "../../zerops/api/account.ts";
import {
  projectKeyOf,
  ZeropsProjectId,
  type OrganizationRef,
  type ProjectRef,
  type ScopeAuthority,
} from "../../zerops/data/index.ts";
import { placeProjects, placementsOf, type HqPlacements } from "../../zerops/hq/placement.ts";
import type { Projection } from "../store.ts";
import { platformInventory } from "./platformInventory.ts";
import { hqMenuNavigation } from "./hqNavigation.ts";
import { hqMateLogins, hqMateReady } from "./hqMates.ts";
import { placementsScope } from "../families/hqNavigation.ts";
import { scopeFreshness } from "./freshness.ts";
import type { ScopeFreshness } from "../../zerops/scopeFreshness.ts";
import { sameValue } from "./equal.ts";

export interface InventoryKey {
  readonly organization: OrganizationRef;
  readonly viewer: ZeropsOrganization | undefined;
}
/** Content and access drawn by inventory consumers, independent of transport status. */
export interface InventoryContents {
  readonly projects: ReadonlyArray<ZeropsProject>;
  readonly projectRefs: ReadonlyMap<string, ProjectRef>;
  readonly authority: ReadonlyMap<string, ScopeAuthority>;
  readonly lost: ReadonlySet<string>;
  readonly deleted: ReadonlyArray<string>;
  readonly isLoading: boolean;
  readonly error: string | null;
}

/** Placement coverage is separate from the app listing and from retained placement values. */
export const inventoryPlacementStatus: Projection<string, ScopeFreshness> = {
  name: "inventoryPlacementStatus",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => scopeFreshness(read, placementsScope(orgId)),
  equals: sameValue,
};

/** HQ's placement facts, with only the labels its Mate overview supplied. */
export const inventoryPlacements: Projection<string, HqPlacements | null> = {
  name: "inventoryPlacements",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const navigation = read.derived(hqMenuNavigation, orgId);
    if (navigation.structure === null) return null;
    const ids = read.members(placementsScope(orgId)).ids;
    return placementsOf(
      navigation.structure,
      new Map(
        ids.flatMap((projectId) => {
          const logins = read.derived(hqMateLogins, { orgId, projectId });
          return logins === undefined ? [] : [[projectId, logins] as const];
        }),
      ),
      new Map(
        ids.flatMap((projectId) => {
          const ready = read.derived(hqMateReady, { orgId, projectId });
          return ready === undefined ? [] : [[projectId, ready] as const];
        }),
      ),
    );
  },
  equals: (a, b) => a === b || (a !== null && b !== null && sameValue([...a], [...b])),
};

export const inventoryContents: Projection<InventoryKey, InventoryContents> = {
  name: "inventoryContents",
  keyOf: (key) => JSON.stringify(key),
  derive: (read, { organization, viewer }) => {
    const orgId = organization.organizationId;
    const platform = read.derived(platformInventory, { orgId, viewer });
    const placements = read.derived(inventoryPlacements, orgId);
    const projects =
      placements === null ? platform.projects : placeProjects(platform.projects, placements);
    const projectRefs = new Map<string, ProjectRef>();
    const authority = new Map<string, ScopeAuthority>();
    for (const id of [...projects.map(({ id }) => id), ...platform.denied]) {
      const ref: ProjectRef = {
        kind: "project",
        organization,
        projectId: ZeropsProjectId.make(id),
      };
      const key = projectKeyOf(ref);
      projectRefs.set(key, ref);
      authority.set(
        key,
        platform.denied.includes(id)
          ? { kind: "withheld", reason: "access-denied", cause: null }
          : { kind: "authorized" },
      );
    }
    return {
      projects,
      projectRefs,
      authority,
      lost: new Set(platform.denied),
      deleted: platform.deleted,
      isLoading: platform.read !== "read",
      error: platform.failure,
    };
  },
  equals: (a, b) =>
    sameValue(
      { ...a, projectRefs: [...a.projectRefs], authority: [...a.authority], lost: [...a.lost] },
      { ...b, projectRefs: [...b.projectRefs], authority: [...b.authority], lost: [...b.lost] },
    ),
};

export const NOT_READ_INVENTORY: InventoryContents = {
  projects: [],
  deleted: [],
  projectRefs: new Map(),
  authority: new Map(),
  lost: new Set(),
  isLoading: true,
  error: null,
};

export type InventoryProjection = Pick<InventoryContents, "projects" | "projectRefs" | "authority">;

export function inventoryProjectRefKey(ref: ProjectRef): string {
  return projectKeyOf(ref);
}

export function findInventoryProjectRef(
  inventory: Pick<InventoryContents, "projectRefs">,
  projectId: string,
  organizationId?: string,
): ProjectRef | null {
  const matches = [...inventory.projectRefs.values()].filter(
    (ref) =>
      ref.projectId === projectId &&
      (organizationId === undefined || ref.organization.organizationId === organizationId),
  );
  return matches.length === 1 ? (matches[0] ?? null) : null;
}
