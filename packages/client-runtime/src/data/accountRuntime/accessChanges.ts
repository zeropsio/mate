/**
 * The person's access in the organization shown, as the client's own live Zerops data gives it, and
 * the one place that hears it move. A reading is their own membership (`/user/info`, read again on
 * a `client-user` frame naming them) and their effective role on each project the organization's
 * roster lists to them (`project` list `add`/`delete`, `userRoles` updates), through the one role
 * function (`resolveMateProjectRole`). Once the roster was whole, a project it lacks is none of
 * theirs.
 *
 * HQ filters every stream read by the projects the person's token reaches and reads them afresh
 * only for a scope asked again (`subscribe`): a move between two readings is the receipt that what
 * HQ sent may no longer be theirs, or that more is. A frame moving nothing of theirs (another
 * person's grant, a status) asks nothing. A first reading, or one not read yet, changes nothing,
 * save their membership: it counts from its first answer, read as HQ's stream opens, like HQ's own
 * first read of them, so a change landing before the roster is first read whole is a move. A move
 * is told once per change of the person's access. A reading is taken only when none of its
 * reads is under way (their membership, the roster read whole, a listed project's absence
 * verified), so the membership and the listing one change brings are one reading, in whatever order
 * they land. Their membership read under way includes the one a refusal of access began when it
 * ended the Zerops attempt, until the next attempt answers. HQ reads Zerops when asked, after the
 * change committed, so the roles the client reads after it (a project whose row was still being
 * read) are not news.
 * A removal from the organization is heard as their own membership leaving (a `client-user` list
 * `delete`), which reads their membership alone: it answers none. The person's organizations, read
 * from that same membership, no longer hold it, so the web moves to their next organization (or to
 * none) and closes that organization's HQ stream itself (1005); HQ ends nothing.
 *
 * @module data/accountRuntime/accessChanges
 */
import type { ZeropsOrgRole } from "@t3tools/shared/zeropsRoles";
import { Atom, type AtomRegistry } from "effect/reactivity";

import { detailScopeOf } from "../demand.ts";
import { projectsScope } from "../families/project.ts";
import { sameValue } from "../projections/equal.ts";
import { platformMembership } from "../projections/platformCapabilities.ts";
import { accountReadsAtom } from "../reads.ts";
import type { Projection } from "../store.ts";
import { resolveMateProjectRole } from "../../zerops/mateAccess.ts";

/** What one reading knows of the person's access in one organization. */
interface AccessReading {
  /** What HQ answers their membership by (role and flags); `none` when they hold none there. */
  readonly membership: string;
  /** Each project the roster lists to them, with their effective role; `unknown` until its row is read. */
  readonly projects: Readonly<Record<string, ZeropsOrgRole | "unknown">>;
  /** Whether the roster is whole: a project it lacks is none of theirs. */
  readonly complete: boolean;
}

/** Their membership alone, while a read of their access is under way: only its first answer counts. */
interface FirstMembership {
  readonly membership: string;
  readonly projects: null;
}

interface AccessFrame {
  /** The organization shown; null without one. */
  readonly orgId: string | null;
  /** Null until their membership there is read; their membership alone while a read is under way. */
  readonly reading: AccessReading | FirstMembership | null;
}

/** The person's access as last read in one organization. */
interface AccessHeld {
  readonly orgId: string;
  readonly membership: string;
  /** Each project's role as last read; `unread` for one listed whose row was never read. */
  readonly roles: Readonly<Record<string, ZeropsOrgRole | "unread">>;
  /** The roster was whole once: a project not held is one they had no access to. */
  readonly whole: boolean;
}

const membershipOf = (viewer: {
  readonly roleCode?: string | undefined;
  readonly canCreateProjects?: boolean | undefined;
  readonly canViewFinances?: boolean | undefined;
  readonly canEditFinances?: boolean | undefined;
}): string =>
  [
    viewer.roleCode ?? "",
    viewer.canCreateProjects === true,
    viewer.canViewFinances === true,
    viewer.canEditFinances === true,
  ].join("/");

/** The person's access in an organization, from its roster and their own membership. */
const personAccess: Projection<string, AccessReading | FirstMembership | null> = {
  name: "personAccess",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const membership = read.derived(platformMembership, orgId);
    if (membership.kind !== "known") return null;
    const viewer = membership.viewer;
    if (viewer === undefined) return { membership: "none", projects: {}, complete: true };
    const roster = read.members(projectsScope(orgId));
    const ownMembership = read.members(
      detailScopeOf(orgId, { family: "organizationUser", ownerId: orgId }),
    );
    // A half-landed change is no reading: one of its reads is still under way.
    if (ownMembership.reading || roster.reading || roster.unverified.length > 0)
      return { membership: membershipOf(viewer), projects: null };
    const projects: Record<string, ZeropsOrgRole | "unknown"> = {};
    for (const projectId of roster.ids) {
      const fact = read.fact("project", projectId);
      projects[projectId] =
        fact.kind === "known" ? resolveMateProjectRole({ project: fact.value, viewer }) : "unknown";
    }
    return { membership: membershipOf(viewer), projects, complete: roster.coverage === "complete" };
  },
  equals: sameValue,
};

/**
 * One frame against the last reading of the same organization: the projects whose access moved,
 * or null when nothing of the person's did. An empty list is their membership alone moving.
 */
function accessStep(
  held: AccessHeld | null,
  frame: AccessFrame,
): { readonly held: AccessHeld | null; readonly moved: ReadonlyArray<string> | null } {
  if (frame.orgId === null) return { held: null, moved: null };
  const same = held?.orgId === frame.orgId ? held : null;
  const reading = frame.reading;
  if (reading === null) return { held: same, moved: null };
  // Their membership counts from its first answer: a change landing before the first whole
  // reading moved what HQ read them by. Later, a reading under way is no reading.
  if (reading.projects === null)
    return {
      held: same ?? { orgId: frame.orgId, membership: reading.membership, roles: {}, whole: false },
      moved: null,
    };
  const before = (projectId: string): ZeropsOrgRole | "unread" =>
    same?.roles[projectId] ?? (same?.whole === true ? "NO_ACCESS" : "unread");
  const roles: Record<string, ZeropsOrgRole | "unread"> = {};
  const moved: string[] = [];
  for (const [projectId, role] of Object.entries(reading.projects)) {
    const was = before(projectId);
    if (role === "unknown") {
      roles[projectId] = was;
      continue;
    }
    roles[projectId] = role;
    if (was !== "unread" && was !== role) moved.push(projectId);
  }
  for (const [projectId, was] of Object.entries(same?.roles ?? {})) {
    if (projectId in reading.projects) continue;
    if (!reading.complete) roles[projectId] = was;
    else if (was !== "NO_ACCESS") moved.push(projectId);
  }
  const next: AccessHeld = {
    orgId: frame.orgId,
    membership: reading.membership,
    roles,
    whole: reading.complete || same?.whole === true,
  };
  const membershipMoved = same !== null && same.membership !== reading.membership;
  if (same === null || (!membershipMoved && moved.length === 0)) return { held: next, moved: null };
  // HQ reads the person afresh once told: a role still being read now is the same change.
  for (const [projectId, role] of Object.entries(reading.projects))
    if (role === "unknown") roles[projectId] = "unread";
  return { held: next, moved };
}

const NO_FRAME: AccessFrame = { orgId: null, reading: null };

/** The person's access in the organization the mounted account shows. */
const shownAccessAtom = Atom.make((get): AccessFrame => {
  const account = get(accountReadsAtom);
  if (account === null || account.orgId === null) return NO_FRAME;
  return {
    orgId: account.orgId,
    reading: get(account.data.project(personAccess, account.orgId)),
  };
}).pipe(Atom.withLabel("account:shown-access"));

/** Hears each move of the person's access, with the projects it moved; the result stops hearing. */
export function followAccessChanges(
  registry: AtomRegistry.AtomRegistry,
  onChange: (projects: ReadonlyArray<string>, membershipChanged: boolean) => void,
): () => void {
  let held: AccessHeld | null = null;
  return registry.subscribe(
    shownAccessAtom,
    (frame) => {
      const step = accessStep(held, frame);
      const membershipChanged = held?.membership !== step.held?.membership;
      held = step.held;
      if (step.moved !== null) onChange(step.moved, membershipChanged);
    },
    { immediate: true },
  );
}
