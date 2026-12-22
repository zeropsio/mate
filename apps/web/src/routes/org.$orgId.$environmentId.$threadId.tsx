import { createFileRoute } from "@tanstack/react-router";

import { OrganizationAddress } from "../components/zerops/OrganizationAddress";

/** A conversation named from outside the app (a notification), with the organization it is in. */
export const Route = createFileRoute("/org/$orgId/$environmentId/$threadId")({
  component: function Conversation() {
    const { orgId, environmentId, threadId } = Route.useParams();
    return (
      <OrganizationAddress
        orgId={orgId}
        target={{ kind: "conversation", environmentId, threadId }}
      />
    );
  },
});
