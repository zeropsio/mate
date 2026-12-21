import { createFileRoute } from "@tanstack/react-router";

import { OrganizationConversation } from "../components/zerops/OrganizationConversation";

/** A conversation named from outside the app (a notification), with the organization it is in. */
export const Route = createFileRoute("/org/$orgId/$environmentId/$threadId")({
  component: function Conversation() {
    return <OrganizationConversation {...Route.useParams()} />;
  },
});
