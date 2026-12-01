import { createFileRoute, redirect } from "@tanstack/react-router";

import { PreviewWindowPage } from "../components/zerops/previewWindow/PreviewWindowPage";
import { previewAddressSearch } from "../components/zerops/previewWindow/previewWindow.logic";
import { useApplicationPlaces } from "../components/zerops/system/useApplicationPlaces";
import { addressReaders } from "../components/zerops/useConversationAddresses";
import { useAppAddresses } from "../zerops/useAppAddresses";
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
  const application = useApplicationPlaces(groupId);
  const addresses = useAppAddresses(groupId, application, addressReaders);
  return <PreviewWindowPage groupId={groupId} {...addresses} />;
}
