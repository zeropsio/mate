import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { Spinner } from "../ui/spinner";
import { StatusPage } from "../ui/status-page";

/**
 * Opens a conversation in its own organization: that one is selected first, then the conversation's
 * own address takes this one's place, so Back and a reload never pass here again.
 */
export function OrganizationConversation({
  orgId,
  environmentId,
  threadId,
}: {
  readonly orgId: string;
  readonly environmentId: string;
  readonly threadId: string;
}) {
  const { activeOrganization, organizations, selectOrganization, status } = useZeropsSession();
  const navigate = useNavigate();
  const wanted = organizations.find((organization) => organization.id === orgId);
  const membershipId = wanted?.membershipId;
  const open = activeOrganization !== null && activeOrganization.id === orgId;

  useEffect(() => {
    if (membershipId === undefined) return;
    if (!open) {
      void selectOrganization(membershipId);
      return;
    }
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId, threadId },
      replace: true,
    });
  }, [environmentId, membershipId, navigate, open, selectOrganization, threadId]);

  return <OrganizationConversationView member={status !== "signed-in" || wanted !== undefined} />;
}

export function OrganizationConversationView({ member }: { readonly member: boolean }) {
  if (!member)
    return (
      <StatusPage title="You can't open this conversation">
        <p>It is in an organization you are not a member of.</p>
      </StatusPage>
    );
  return <StatusPage mark={<Spinner size="md" />} title="Opening the conversation…" />;
}
