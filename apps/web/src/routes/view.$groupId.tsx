import { createFileRoute, redirect } from "@tanstack/react-router";

import { PreviewWindowPage } from "../components/zerops/previewWindow/PreviewWindowPage";
import { previewAddressSearch } from "../components/zerops/previewWindow/previewWindow.logic";
import { usePreviewTargets } from "../components/zerops/previewWindow/usePreviewTargets";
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
  const targets = usePreviewTargets(groupId);
  return <PreviewWindowPage groupId={groupId} {...targets} />;
}
