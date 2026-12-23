/**
 * Zerops organization scope.
 *
 * Zerops permissions belong to a `clientUser` membership, not to a bare
 * client id. Persisting and switching that exact membership mirrors the
 * platform GUI and keeps role/capability decisions attached to the account
 * row they came from.
 */

import type { ZeropsOrganization } from "./api/account.ts";

interface ZeropsOrganizationSelectionInput {
  /** The organization the address names (`/org/<id>`): it wins over the remembered membership. */
  readonly preferredClientId: string | null;
  /** The exact membership remembered by this client. */
  readonly storedClientUserId: string | null;
  /**
   * The organizations are Zerops' answer of this load; false while they are the person as this
   * browser kept them from an earlier load, which lacks an organization made since.
   */
  readonly answered: boolean;
}

/** Which membership is selected, or why none is yet. */
export type ZeropsOrganizationDecision<O = ZeropsOrganization> =
  | { readonly kind: "selected"; readonly organization: O }
  /** None is taken for the person: several and none remembered, or none at all. */
  | { readonly kind: "choose" }
  /** The address names an organization the kept list lacks: Zerops' answer decides it. */
  | { readonly kind: "wait" };

/**
 * The one decision of which membership is selected: the organization the address names first,
 * then the remembered membership. An address naming one the kept list lacks waits for Zerops'
 * answer, which holds an organization made a moment before; one Zerops' answer lacks too is not
 * the person's and decides nothing. When the remembered membership left (the person was removed
 * from that organization), the selection moves to the next: the first organization in the
 * person's own membership list, or none when none is left. With nothing remembered, the only
 * organization is selected and several ask for a choice.
 */
export function resolveActiveZeropsOrganization<
  O extends Pick<ZeropsOrganization, "id" | "membershipId">,
>(
  organizations: ReadonlyArray<O>,
  input: ZeropsOrganizationSelectionInput,
): ZeropsOrganizationDecision<O> {
  const taken = (organization: O | undefined): ZeropsOrganizationDecision<O> =>
    organization === undefined ? { kind: "choose" } : { kind: "selected", organization };
  if (input.preferredClientId) {
    const preferred = organizations.find(
      (organization) => organization.id === input.preferredClientId,
    );
    if (preferred) return taken(preferred);
    if (!input.answered) return { kind: "wait" };
  }
  if (input.storedClientUserId) {
    const storedMembership = organizations.find(
      (organization) => organization.membershipId === input.storedClientUserId,
    );
    return taken(storedMembership ?? organizations[0]);
  }
  return taken(organizations.length === 1 ? organizations[0] : undefined);
}

/** What a membership's record says of whose it is and whether it stands. */
export interface ZeropsMembershipRow {
  readonly id: string;
  readonly clientId?: string | undefined;
  readonly status?: string | undefined;
  readonly client?: { readonly id?: string | undefined } | undefined;
}

/** The active memberships of a person's record, the first of each organization. */
export function activeZeropsMemberships<Membership extends ZeropsMembershipRow>(
  memberships: ReadonlyArray<Membership>,
): ReadonlyArray<{
  readonly id: string;
  readonly membershipId: string;
  readonly membership: Membership;
}> {
  const active = new Map<
    string,
    { readonly id: string; readonly membershipId: string; readonly membership: Membership }
  >();
  for (const membership of memberships) {
    if (membership.status && membership.status !== "ACTIVE") continue;
    const id = membership.clientId ?? membership.client?.id ?? "";
    if (id && !active.has(id)) active.set(id, { id, membershipId: membership.id, membership });
  }
  return [...active.values()];
}

/** Which organization an opening asks HQ for ahead of Zerops' answer. */
export type ZeropsOrganizationAhead =
  | { readonly kind: "named"; readonly orgId: string }
  /** Nothing names one: HQ opens the person's only organization, and refuses to pick of several. */
  | { readonly kind: "only" }
  /** The person chooses it. */
  | { readonly kind: "choose" };

/**
 * {@link resolveActiveZeropsOrganization} for the page's first script, which runs ahead of Zerops'
 * answer: over the memberships this browser kept, `null` where it kept none. An organization only
 * the address or the remembered choice names is asked for, and HQ's door says whose it is.
 */
export function zeropsOrganizationAhead(
  kept: ReadonlyArray<Pick<ZeropsOrganization, "id" | "membershipId">> | null,
  input: {
    readonly preferredClientId: string | null;
    readonly stored: { readonly clientId: string | null; readonly clientUserId: string | null };
  },
): ZeropsOrganizationAhead {
  const { preferredClientId, stored } = input;
  if (kept !== null) {
    const decision = resolveActiveZeropsOrganization(kept, {
      preferredClientId,
      storedClientUserId: stored.clientUserId,
      answered: false,
    });
    if (decision.kind === "selected") return { kind: "named", orgId: decision.organization.id };
    if (decision.kind === "choose") return { kind: "choose" };
  }
  const orgId = preferredClientId ?? stored.clientId;
  return orgId === null ? { kind: "only" } : { kind: "named", orgId };
}

export function zeropsOrganizationRoleLabel(organization: ZeropsOrganization): string {
  return zeropsRoleWords(organization) ?? "Member";
}

/**
 * A membership's role in the words the invite and Team use: a preset's name (Owner, Admin,
 * Developer, Guest), or what a Zerops role no preset names reaches. Never a Zerops role code.
 */
export function zeropsRoleWords(membership: {
  readonly roleCode?: string | undefined;
  readonly canCreateProjects?: boolean | undefined;
}): string | undefined {
  switch (membership.roleCode) {
    case "OWNER":
      return "Owner";
    case "ADMIN":
      return "Admin";
    case "BASIC_USER":
      return "Works on every project";
    case "READ_ONLY":
      return "Sees every project";
    case "NO_ACCESS":
      return membership.canCreateProjects === true ? "Developer" : "Guest";
    default:
      return undefined;
  }
}
