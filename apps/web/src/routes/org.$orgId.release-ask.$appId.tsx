import { createFileRoute } from "@tanstack/react-router";

import { OrganizationAddress } from "../components/zerops/OrganizationAddress";

/** A release request named from outside the app (a notification), with the organization it is in. */
export const Route = createFileRoute("/org/$orgId/release-ask/$appId")({
  component: function ReleaseAsk() {
    const { orgId, appId } = Route.useParams();
    return <OrganizationAddress orgId={orgId} target={{ kind: "release-ask", appId }} />;
  },
});
