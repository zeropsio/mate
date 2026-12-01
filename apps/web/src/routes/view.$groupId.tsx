import { createFileRoute, redirect } from "@tanstack/react-router";

import { PreviewWindowPage } from "../components/zerops/previewWindow/PreviewWindowPage";
import { useApplicationAddresses } from "../components/zerops/system/useApplicationAddresses";
import { useApplicationPlaces } from "../components/zerops/system/useApplicationPlaces";
import { previewAddressSearch } from "../zerops/previewWindowLocation";
import { resolveDoor } from "./-door";
import { loadDoorEnvironmentCount } from "./-doorEnvironments";

export const Route = createFileRoute("/view/$groupId")({
  validateSearch: previewAddressSearch,
  beforeLoad: async ({ context, location }) => {
    const door = resolveDoor(context.authGateState, {
      pathname: location.pathname,
      environmentCount: await loadDoorEnvironmentCount(),
    });
    if (door.redirect !== null) throw redirect({ to: door.redirect, replace: true });
  },
  component: PreviewRoute,
});

function PreviewRoute() {
  const { groupId } = Route.useParams();
  const search = Route.useSearch();
  const application = useApplicationPlaces(groupId);
  const addresses = useApplicationAddresses(groupId, application, {
    from: search.from === "conversation" ? search : undefined,
  });
  return <PreviewWindowPage groupId={groupId} {...addresses} />;
}
