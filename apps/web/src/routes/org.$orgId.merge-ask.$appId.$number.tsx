import { createFileRoute } from "@tanstack/react-router";

import { OrganizationAddress } from "../components/zerops/OrganizationAddress";

/** A change somebody asks to be merged, named from outside the app (a notification), with its organization. */
export const Route = createFileRoute("/org/$orgId/merge-ask/$appId/$number")({
  component: function MergeAsk() {
    const { orgId, appId, number } = Route.useParams();
    return (
      <OrganizationAddress
        orgId={orgId}
        target={{ kind: "merge-ask", appId, number: Number(number) }}
      />
    );
  },
});
