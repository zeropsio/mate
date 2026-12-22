import { createFileRoute } from "@tanstack/react-router";

import {
  OrganizationAddress,
  type OrganizationAddressTarget,
} from "../components/zerops/OrganizationAddress";

const HOME: OrganizationAddressTarget = { kind: "home" };

/**
 * An organization named from outside the app (HQ's link to an organization it just made): it opens
 * ahead of the one the browser had last, past the sign-in, and the app goes home in it.
 */
export const Route = createFileRoute("/org/$orgId/")({
  component: function Organization() {
    return <OrganizationAddress orgId={Route.useParams().orgId} target={HOME} />;
  },
});
