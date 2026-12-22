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
export type ZeropsOrganizationDecision =
  | { readonly kind: "selected"; readonly organization: ZeropsOrganization }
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
export function resolveActiveZeropsOrganization(
  organizations: ReadonlyArray<ZeropsOrganization>,
  input: ZeropsOrganizationSelectionInput,
): ZeropsOrganizationDecision {
  const taken = (organization: ZeropsOrganization | undefined): ZeropsOrganizationDecision =>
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
