import { useAppAddresses } from "~/zerops/useAppAddresses";
import { addressTime } from "../browserSites.logic";
import { environmentTitle } from "../place/place.logic";
import { mateSitesRows, readsLeases, type SitesMateFacts } from "../SidebarProjectSites.logic";

const addressReaders = {
  readsLeases,
  sitesOf: (mate: SitesMateFacts) => {
    const sites = mateSitesRows(mate);
    return {
      sites: [
        ...(sites?.services ?? []).flatMap((site) => (site.kind === "running-version" ? [] : [site])),
        ...(sites?.links ?? []).map(({ service, url }) => ({ kind: "tool" as const, service, url })),
      ],
    };
  },
  stageTitle: (name: string) => environmentTitle("stage", name),
  addressTime,
};

/** The application window and chat panel use the same address evidence. */
export function useApplicationAddresses(
  groupId: string | undefined,
  application: Parameters<typeof useAppAddresses>[1],
  conversation?: Parameters<typeof useAppAddresses>[3],
) {
  return useAppAddresses(groupId, application, addressReaders, conversation);
}
