import { useAppAddresses } from "~/zerops/useAppAddresses";

import { addressTime } from "./browserSites.logic";
import { environmentTitle } from "./place/place.logic";
import { mateSitesRows, readsLeases, type SitesMateFacts } from "./SidebarProjectSites.logic";

const addressReaders = {
  readsLeases,
  sitesOf: (mate: SitesMateFacts) =>
    (mateSitesRows(mate)?.services ?? []).flatMap((site) =>
      site.kind === "running-version" ? [] : [site],
    ),
  stageTitle: (name: string) => environmentTitle("stage", name),
  addressTime,
};

/** Wire the application address projection to the web's existing readers. */
export function useApplicationAddresses(
  groupId: string,
  application: Parameters<typeof useAppAddresses>[1],
) {
  return useAppAddresses(groupId, application, addressReaders);
}
