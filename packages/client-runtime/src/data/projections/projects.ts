/**
 * The organization's projects as the roster lists them: every project it admits now, whether the
 * list is whole, and how current it is. A project that left the roster stays listed until its
 * owner proves it deleted or withholds it; an outage keeps what was read and says it is catching
 * up. Where HQ places a project is HQ's: a project nobody placed yet is listed all the same.
 * A project HQ places that the roster does not name yet — Zerops' search trails a project just
 * made and its grants — is listed once its own row, read by its id (`data/placedRows.ts`), says
 * it is the organization's: Zerops answering that read is its word that the viewer reads it.
 *
 * @module data/projections/projects
 */
import { detailScopeOf } from "../demand.ts";
import { placementsScope } from "../families/hqNavigation.ts";
import { projectsScope, ROUTE_PROJECT, type ProjectValue } from "../families/project.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { scopeFreshness } from "./freshness.ts";
import { hqLinkOf } from "./hqLink.ts";
import { zeropsSilent } from "./zeropsSilent.ts";
import type { ScopeFreshness } from "../../zerops/scopeFreshness.ts";

/** Where the roster's read stands: not asked for, its first baseline under way, or read. */
export type RosterRead = "unread" | "reading" | "read";

export interface OrganizationProjects extends Omit<ScopeFreshness, "complete"> {
  /**
   * The listed projects whose row is read, by name: one leaving or joining moves no other.
   */
  readonly projects: ReadonlyArray<ProjectValue>;
  readonly read: RosterRead;
  /**
   * The roster is read and nothing of it is still open: every member's row is read and no
   * departure waits for its owner's word. Only a complete roster may say "no such project".
   */
  readonly complete: boolean;
}

declare const evidence: unique symbol;
/**
 * What Zerops confirms of one project to the viewer. `known`: listed by the search (`roster`) or
 * read by its id ahead of it (`own`); `verifying`: the search dropped it and its departure is being
 * checked, so it is drawn and nothing is offered on it; `elsewhere`: another organization's;
 * `unknown`: nothing says yet, never a refusal.
 */
type Answer =
  | { readonly kind: "known"; readonly project: ProjectValue; readonly source: "roster" | "own" }
  | { readonly kind: "verifying"; readonly project: ProjectValue }
  | { readonly kind: "denied"; readonly name?: string }
  | { readonly kind: "deleted"; readonly name?: string }
  | { readonly kind: "unknown" }
  | { readonly kind: "elsewhere" };
type ProjectEvidence = {
  [K in Answer["kind"]]: Extract<Answer, { kind: K }> & { readonly [evidence]: K };
}[Answer["kind"]];

type Membership = "listed" | "verifying" | "excluded";
const projectRoster: Projection<string, ReadonlyMap<string, Membership>> = {
  name: "projectRoster",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const { ids, unverified, excluded } = read.members(projectsScope(orgId));
    const roster = new Map<string, Membership>();
    for (const id of excluded) roster.set(id, "excluded");
    for (const id of unverified) roster.set(id, "verifying");
    for (const id of ids) roster.set(id, "listed");
    return roster;
  },
  equals: sameValue,
};

/** Search can trail a new project. Only a read by id can supply a row missing from the roster. */
export function projectEvidenceFor(read: ProjectionReads, orgId: string) {
  const roster = read.derived(projectRoster, orgId);
  const answer = (id: string): Answer => {
    const fact = read.fact("project", id);
    if (fact.kind === "unknown") return { kind: "unknown" };
    if (fact.kind !== "known") {
      const kind =
        fact.kind === "deleted" ? "deleted" : fact.reason === "denied" ? "denied" : "unknown";
      return { kind, ...(fact.label === undefined ? {} : { name: fact.label }) };
    }
    const project = fact.value;
    if (project.clientId !== orgId)
      return { kind: project.clientId === undefined ? "unknown" : "elsewhere" };
    const membership = roster.get(id);
    if (membership === "verifying") return { kind: "verifying", project };
    if (membership === "listed") return { kind: "known", project, source: "roster" };
    // A push replaces the fact's scope while the by-id read still confirms the project.
    const own = detailScopeOf(orgId, { family: "project", listing: "project", ownerId: id });
    const ahead = detailScopeOf(orgId, { family: "project", listing: ROUTE_PROJECT, ownerId: id });
    return read.members(own).ids.includes(id) || read.members(ahead).ids.includes(id)
      ? { kind: "known", project, source: "own" }
      : { kind: "unknown" };
  };
  return (id: string) => answer(id) as ProjectEvidence;
}

const byName = (left: ProjectValue, right: ProjectValue) =>
  left.name.localeCompare(right.name) || left.id.localeCompare(right.id);

export const organizationProjects: Projection<string, OrganizationProjects> = {
  name: "organizationProjects",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const scope = projectsScope(orgId);
    const { complete: baselined, ...freshness } = scopeFreshness(read, scope);
    const roster = read.derived(projectRoster, orgId);
    const project = projectEvidenceFor(read, orgId);
    const projects: ProjectValue[] = [];
    let unreadRows = false;
    for (const [id, membership] of roster) {
      if (membership === "excluded") continue;
      const row = project(id);
      if (row.kind === "known" || row.kind === "verifying") projects.push(row.project);
      if (row.kind !== "known") unreadRows = true;
    }
    for (const id of read.members(placementsScope(orgId)).ids) {
      if (roster.has(id)) continue;
      const row = project(id);
      if (row.kind === "known") projects.push(row.project);
    }
    const phase = read.phase(scope);
    return {
      projects: projects.sort(byName),
      read: baselined ? "read" : phase === "idle" || phase === "paused" ? "unread" : "reading",
      complete: baselined && !unreadRows,
      ...freshness,
      // Its registration goes through Zerops' search, which nobody waits for: failing alone, it is
      // no outage while HQ and Zerops' own reads answer.
      reconnecting:
        freshness.reconnecting &&
        (hqLinkOf(read, orgId).kind !== "live" || read.derived(zeropsSilent, orgId)),
    };
  },
  equals: sameValue,
};

/**
 * Whether the roster's latest read has answered: its scope is live, not waiting on a read asked
 * again (`AccountObservation.rereadListing`). Unlike `live`, a reconnect's grace does not hold it.
 */
export const rosterAnswered: Projection<string, boolean> = {
  name: "rosterAnswered",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => read.phase(projectsScope(orgId)) === "live",
  equals: Object.is,
};

/** One project as the account's store holds it; `null` while it holds no value of it. */
export const listedProject: Projection<
  { readonly orgId: string; readonly projectId: string },
  ProjectValue | null
> = {
  name: "listedProject",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const standing = read.derived(projectStanding, key);
    return standing.kind === "listed" ? standing.project : null;
  },
  equals: sameValue,
};

/** Whether the owner proved a project deleted: what HQ still places of it is drawn no more. */
export const projectGone: Projection<
  { readonly orgId: string; readonly projectId: string },
  boolean
> = {
  name: "projectGone",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { projectId }) => read.fact("project", projectId).kind === "deleted",
  equals: sameValue,
};

/**
 * Where one project stands with the viewer (`projectEvidenceFor`): listed while Zerops confirms it
 * or verifies its departure, denied once its owner refused it, deleted once proven, otherwise not
 * known.
 */
export type ProjectStanding =
  | { readonly kind: "listed"; readonly project: ProjectValue }
  | { readonly kind: "denied"; readonly name?: string }
  | { readonly kind: "deleted"; readonly name?: string }
  | { readonly kind: "unknown" };

export const projectStanding: Projection<
  { readonly orgId: string; readonly projectId: string },
  ProjectStanding
> = {
  name: "projectStanding",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { orgId, projectId }) => {
    const row = projectEvidenceFor(read, orgId)(projectId);
    switch (row.kind) {
      case "known":
      case "verifying":
        return { kind: "listed", project: row.project };
      case "deleted":
      case "denied":
        return row;
      case "elsewhere":
      case "unknown":
        return { kind: "unknown" };
    }
  },
  equals: sameValue,
};

/**
 * Whether a project's own row is read, by its id: where the roster does not list it yet, or where a
 * NO_ACCESS member's listing row names no grant of theirs. An organization member is judged on
 * their membership, and whose a Mate is comes from HQ's person facts; neither asks Zerops per
 * project. Its one reader is the account's hold (`data/placedRows.ts`). Held `userRoles` came from
 * the own row and never release this demand: only the listing naming the viewer's grant does.
 */
export function ownRowWanted(read: ProjectionReads, orgId: string, viewerRole: string | undefined) {
  const roster = read.derived(projectRoster, orgId);
  const project = projectEvidenceFor(read, orgId);
  const { reading } = read.members(projectsScope(orgId));
  return (id: string) => {
    if (!roster.has(id)) return true;
    if (reading || viewerRole !== "NO_ACCESS") return false;
    const row = project(id);
    return row.kind === "known" && row.source === "roster" && !row.project.listingNamesGrants;
  };
}
