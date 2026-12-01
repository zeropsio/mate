import { useAppAddresses } from "~/zerops/useAppAddresses";
import { addressTime } from "../browserSites.logic";
import { environmentTitle } from "../place/place.logic";
import { mateSitesRows, readsLeases, type SitesMateFacts } from "../SidebarProjectSites.logic";
import { useApplicationPlaces } from "./useApplicationPlaces";

const addressReaders = {
  readsLeases,
  sitesOf: (mate: SitesMateFacts) => {
    const sites = mateSitesRows(mate);
    return [
      ...(sites?.services ?? []).flatMap((site) => (site.kind === "running-version" ? [] : [site])),
      ...(sites?.links ?? []).map(({ service, url }) => ({ kind: "tool" as const, service, url })),
    ];
  },
  stageTitle: (name: string) => environmentTitle("stage", name),
  addressTime,
};

/** The application window and chat panel use the same address evidence. */
export function useApplicationAddresses(
  groupId: string | undefined,
  standaloneMate?: { readonly projectId?: string | undefined; readonly name: string },
) {
  const application = useApplicationPlaces(groupId ?? "");
  return useAppAddresses(groupId, application, addressReaders, standaloneMate);
}
