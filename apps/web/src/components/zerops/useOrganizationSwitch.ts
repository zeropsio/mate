/** Switching the organization the app shows, the same from the list, the account menu, the keys and Search. */
import {
  type ZeropsOrganization,
  type ZeropsOrganizationInvitation,
  zeropsInvitationsFromUser,
} from "@t3tools/client-runtime/zerops";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";

import { useZeropsSessionOptional } from "~/zerops/sessionContext";

import { organizationSwitchLanding } from "./SidebarZeropsAccount.logic";

const NONE: ReadonlyArray<ZeropsOrganization> = [];

/** The person's organizations in the order of their memberships, and the one the app shows. */
export function useOrganizations(): {
  readonly organizations: ReadonlyArray<ZeropsOrganization>;
  readonly current: ZeropsOrganization | null;
} {
  const session = useZeropsSessionOptional();
  return session?.status === "signed-in"
    ? { organizations: session.organizations, current: session.activeOrganization }
    : { organizations: NONE, current: null };
}

/** Organizations that invited the person and wait for them to accept. */
export function useOrganizationInvitations(): ReadonlyArray<ZeropsOrganizationInvitation> {
  const user = useZeropsSessionOptional()?.user ?? null;
  return useMemo(() => (user === null ? [] : zeropsInvitationsFromUser(user)), [user]);
}

/** Shows another organization, and leaves a page that only the previous one has. */
export function useSwitchOrganization(): (membershipId: string) => void {
  const session = useZeropsSessionOptional();
  const select = session?.selectOrganization;
  const from = session?.activeOrganization?.membershipId;
  const navigate = useNavigate();
  const router = useRouter();
  return useCallback(
    (membershipId) => {
      const landing = organizationSwitchLanding({
        pathname: router.state.location.pathname,
        from,
        to: membershipId,
      });
      // Navigates once the switch is made, so the home opens on the new organization.
      void select?.(membershipId).then(() => {
        if (landing !== null) void navigate({ to: landing });
      });
    },
    [from, navigate, router, select],
  );
}
