import { createFileRoute, redirect } from "@tanstack/react-router";

import {
  mateSitesRows,
  readsLeases,
  type SitesMateFacts,
} from "../components/zerops/SidebarProjectSites.logic";
import { addressTime } from "../components/zerops/browserSites.logic";
import { environmentTitle } from "../components/zerops/place/place.logic";
import { PreviewWindowPage } from "../components/zerops/previewWindow/PreviewWindowPage";
import { previewAddressSearch } from "../components/zerops/previewWindow/previewWindow.logic";
import { useApplicationPlaces } from "../components/zerops/system/useApplicationPlaces";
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

const addressReaders = {
  readsLeases,
  sitesOf: (mate: SitesMateFacts) =>
    (mateSitesRows(mate)?.services ?? []).flatMap((site) =>
      site.kind === "running-version" ? [] : [site],
    ),
  stageTitle: (name: string) => environmentTitle("stage", name),
  addressTime,
};

function PreviewRoute() {
  const { groupId } = Route.useParams();
  const search = Route.useSearch();
  const application = useApplicationPlaces(groupId);
  const addresses = useAppAddresses(
    groupId,
    application,
    addressReaders,
    search.from === "conversation" ? search : undefined,
  );
  return <PreviewWindowPage groupId={groupId} {...addresses} />;
}
