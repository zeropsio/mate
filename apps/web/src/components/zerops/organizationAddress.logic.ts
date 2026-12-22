/**
 * What an address naming an organization (`/org/<id>`, a conversation or a release request in it)
 * shows while the session chooses the organization: it is open, still opening, or not the person's.
 */
import type { ZeropsOrganizationStatus, ZeropsSessionStatus } from "~/zerops/ZeropsSessionProvider";

export type OrganizationAddressVerdict = "opening" | "open" | "not-a-member";

/** The session has chosen: an organization, or that the person picks one. */
const CHOSEN: ReadonlySet<ZeropsOrganizationStatus> = new Set(["selected", "needs-selection"]);

export function organizationAddressVerdict(input: {
  readonly orgId: string;
  readonly status: ZeropsSessionStatus;
  readonly organizationStatus: ZeropsOrganizationStatus;
  readonly organizationIds: ReadonlyArray<string>;
  readonly activeOrganizationId: string | null;
}): OrganizationAddressVerdict {
  if (input.status !== "signed-in") return "opening";
  if (input.organizationIds.includes(input.orgId))
    return input.activeOrganizationId === input.orgId ? "open" : "opening";
  // Until the session has chosen, the list may be the one this browser kept from an earlier load,
  // which lacks an organization made a moment before: only a choice made on Zerops' answer says
  // the person is not a member (`resolveActiveZeropsOrganization`).
  return CHOSEN.has(input.organizationStatus) ? "not-a-member" : "opening";
}
