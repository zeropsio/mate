import { roleAtLeast } from "@t3tools/shared/zeropsRoles";

/** One entry of a member's own list, as `GET /client-user/{id}/roles` names it. */
export interface ProjectGrantEntry {
  readonly projectId: string;
  readonly roleCode: string;
}

/**
 * What the viewer may do to a member's access to an app: choose their level, and remove them — or,
 * for an invitation not joined yet, withdraw it. `null` where they may do neither. Only an owner or
 * an admin of the organization changes access (Zerops refuses everyone else); an owner's or an
 * admin's role gives them everything, so theirs is never changed here — and nobody changes their
 * own.
 */
export function appAccessActions(input: {
  readonly viewer: { readonly roleCode?: string; readonly membershipId: string } | undefined;
  readonly member: { readonly id: string; readonly roleCode?: string; readonly pending: boolean };
}): { readonly end: "remove" | "withdraw" } | null {
  const { viewer, member } = input;
  if (viewer === undefined || !roleAtLeast(viewer.roleCode, "ADMIN")) return null;
  if (member.id === viewer.membershipId || roleAtLeast(member.roleCode, "ADMIN")) return null;
  return { end: member.pending ? "withdraw" : "remove" };
}
