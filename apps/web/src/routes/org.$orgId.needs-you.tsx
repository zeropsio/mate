import { createFileRoute } from "@tanstack/react-router";

import {
  OrganizationAddress,
  type OrganizationAddressTarget,
} from "../components/zerops/OrganizationAddress";

const NEEDS_YOU: OrganizationAddressTarget = { kind: "needs-you" };

/** What waits for the person, named from outside the app (a notification), with its organization. */
export const Route = createFileRoute("/org/$orgId/needs-you")({
  component: function NeedsYou() {
    return <OrganizationAddress orgId={Route.useParams().orgId} target={NEEDS_YOU} />;
  },
});
