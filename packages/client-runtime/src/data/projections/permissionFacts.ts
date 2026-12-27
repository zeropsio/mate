/**
 * What the verb rule (`@t3tools/shared/zeropsPermissions`) reads of Zerops for the signed-in
 * person, live: their membership in the organization (`organizationUser`) and each project Zerops
 * confirms to them, with their own override there (`projectEvidenceFor`). An offer stays unknown
 * until each project that decides it has an answer: nothing is offered or refused on a guess.
 *
 * @module data/projections/permissionFacts
 */
import { hqDecisionState, type HqOffers, type HqOfferState } from "@t3tools/shared/hqOffers";
import { isKnownRole } from "@t3tools/shared/zeropsRoles";
import { organizationOffers, type ApplicationFacts } from "@t3tools/shared/zeropsOffers";
import { operateMatePermission, type PermissionFacts } from "@t3tools/shared/zeropsPermissions";

import { resolveMateProjectRole, viewerProjectGrant } from "../../zerops/mateAccess.ts";
import type {
  HqAppDeploysValue,
  HqAppReleasesValue,
  HqStructureValue,
} from "../families/hqNavigation.ts";
import { detailScopeOf } from "../demand.ts";
import { projectsScope } from "../families/project.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { platformMembership } from "./platformCapabilities.ts";
import { projectEvidenceFor } from "./projects.ts";
import { sampledRead } from "./sampled.ts";

interface LivePermissionFacts extends PermissionFacts {
  /** Whether each of these projects and the person's role there is read: an offer over one that is not stays unknown. */
  readonly read: (projectIds: ReadonlyArray<string>) => boolean;
}

export function livePermissionFacts(
  read: ProjectionReads,
  orgId: string,
): LivePermissionFacts | undefined {
  return read.coverage(projectsScope(orgId)) === "complete"
    ? projectPermissionFacts(read, orgId)
    : undefined;
}

/** A Mate's own verbs need only its project, even before the roster answers. */
export function projectPermissionFacts(
  read: ProjectionReads,
  orgId: string,
): LivePermissionFacts | undefined {
  const viewer = read.derived(platformMembership, orgId).viewer;
  // Who they are in Zerops, from the same read their membership comes from (`organizationUser`).
  const user = read.fact("organizationUser", orgId);
  if (viewer === undefined || user.kind !== "known") return undefined;
  const project = projectEvidenceFor(read, orgId);
  return {
    member: {
      userId: user.value.id,
      roleCode: viewer.roleCode,
      canCreateProjects: viewer.canCreateProjects,
    },
    project: (projectId) => {
      const row = project(projectId);
      return row.kind === "known"
        ? { override: viewerProjectGrant({ project: row.project, viewer }) }
        : undefined;
    },
    read: (projectIds) =>
      projectIds.every((id) => {
        const row = project(id);
        if (row.kind === "known")
          return resolveMateProjectRole({ project: row.project, viewer }) !== "unknown";
        return row.kind === "denied" || row.kind === "deleted";
      }),
  };
}

/** The source the organization's verbs are read from, as a person reads its name. */
const MEMBERSHIP_SOURCE = "your membership in this organization from Zerops";

/**
 * The organization's verbs (`organizationOffers`: `create_app`, `structure` and the verbs HQ
 * admits by `structure`), decided from the person's verified Zerops membership alone — HQ's rule
 * reads the organization role and nothing else (mate-hq `internal/permissions`: `AppPermission`
 * for `create_app`, `StructurePermission` for `structure`). No HQ navigation, organization row
 * or project roster is waited on. Not read yet stays `unknown`; a failed or refused read is
 * `unreadable`, never a refusal.
 */
export type OrganizationOffersRead =
  | { readonly kind: "known"; readonly can: HqOffers }
  | Extract<HqOfferState, { readonly kind: "unknown" | "unreadable" }>;

const UNREAD: OrganizationOffersRead = { kind: "unknown" };
const UNREADABLE: OrganizationOffersRead = { kind: "unreadable", source: MEMBERSHIP_SOURCE };

/** Facts `organization.offers` · What may the reader do with the organization? · Key: its id. */
export const organizationOfferStates = {
  name: "organizationOfferStates",
  keyOf: (orgId) => orgId,
  derive: (read, orgId): OrganizationOffersRead => {
    const membership = sampledRead(
      read,
      "organizationUser",
      detailScopeOf(orgId, { family: "organizationUser", ownerId: orgId }),
      orgId,
    );
    const user = membership.value;
    if (user === undefined)
      return membership.status === "failed" || membership.refused ? UNREADABLE : UNREAD;
    // The verified user lists every organization they belong to: absent here, they are none.
    const viewer = read.derived(platformMembership, orgId).viewer;
    if (viewer !== undefined && !isKnownRole(viewer.roleCode)) return UNREADABLE;
    return {
      kind: "known",
      can: organizationOffers({
        member:
          viewer === undefined
            ? undefined
            : {
                userId: user.id,
                roleCode: viewer.roleCode,
                canCreateProjects: viewer.canCreateProjects,
              },
        project: () => undefined,
      }),
    };
  },
  equals: sameValue,
} satisfies Projection<string, OrganizationOffersRead>;

/** One organization verb's state, from its read. */
export const organizationOffer = (read: OrganizationOffersRead, verb: string): HqOfferState =>
  read.kind === "known" ? hqDecisionState(read.can[verb]) : read;

/**
 * Whether the person works in a project — operates its Mate, changes it with their own token: Basic
 * user or above there (`operateMatePermission`). `undefined` until Zerops is read.
 */
export const projectOperator = {
  name: "projectOperator",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { orgId, projectId }) =>
    decided(projectPermissionFacts(read, orgId), [projectId], (facts) =>
      operateMatePermission(facts, projectId),
    )?.allow,
  equals: (a, b) => a === b,
} satisfies Projection<{ readonly orgId: string; readonly projectId: string }, boolean | undefined>;

/** An offer record over these projects, once each is read; `undefined` while any is not. */
export function decided<T>(
  facts: LivePermissionFacts | undefined,
  projectIds: ReadonlyArray<string>,
  offers: (facts: LivePermissionFacts) => T,
): T | undefined {
  return facts !== undefined && facts.read(projectIds) ? offers(facts) : undefined;
}

/**
 * An application as the offers read it (`ApplicationFacts`): the projects HQ holds in it, each by
 * its kind there, where it releases to — its production's project, a Git production, or none — and
 * who merges its changes where it limits that, and the reader's Put live verdict from its releases.
 */
export function applicationFacts(
  deploys: Pick<HqAppDeploysValue, "environments"> | undefined,
  structure: Pick<HqStructureValue, "mergers"> | undefined,
  placements: ReadonlyArray<{ readonly projectId: string; readonly kind: string }>,
  releases: Pick<HqAppReleasesValue, "putLive"> | undefined,
): ApplicationFacts {
  // An outside production is released to by nothing HQ runs: no offer reads it.
  const production = deploys?.environments?.find(
    (environment) => environment.tier === "production" && environment.target.kind !== "outside",
  );
  return {
    projectIds: placements.map((row) => row.projectId),
    placements,
    // Each application read here is one HQ's structure lists to this reader (`madeByReader`).
    listed: true,
    ...(structure?.mergers == null ? {} : { mergers: structure.mergers }),
    ...(releases?.putLive === undefined ? {} : { putLive: releases.putLive }),
    production:
      production === undefined
        ? null
        : production.target.kind === "zerops"
          ? { kind: "zerops", projectId: production.target.projectId }
          : { kind: "git" },
  };
}

/** The projects an application's offers read: its own, and its production's. */
export const applicationProjects = (app: ApplicationFacts): ReadonlyArray<string> =>
  app.production?.kind === "zerops"
    ? [...app.projectIds, app.production.projectId]
    : app.projectIds;
