import { createFileRoute } from "@tanstack/react-router";

import { OrganizationAddress } from "../components/zerops/OrganizationAddress";

/** The person's computers in their Mate, named from outside the app (a notification that one closed), with its organization. */
export const Route = createFileRoute("/org/$orgId/computers/$projectId")({
  component: function Computers() {
    const { orgId, projectId } = Route.useParams();
    return <OrganizationAddress orgId={orgId} target={{ kind: "computers", projectId }} />;
  },
});
