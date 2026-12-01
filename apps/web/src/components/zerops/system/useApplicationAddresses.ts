import { useAppAddresses } from "~/zerops/useAppAddresses";
import { addressTime } from "../browserSites.logic";
import { environmentTitle } from "../place/place.logic";
import { mateSitesRows, readsLeases, type SitesMateFacts } from "../SidebarProjectSites.logic";
import { useApplicationPlaces } from "./useApplicationPlaces";

const addressReaders = {
  readsLeases,
  sitesOf: (mate: SitesMateFacts) =>
    (mateSitesRows(mate)?.services ?? []).filter((site) => site.kind !== "running-version"),
  stageTitle: (name: string) => environmentTitle("stage", name),
  addressTime,
};

/** Both the Versions window and the conversation read the same application addresses. */
export function useApplicationAddresses(groupId: string | undefined) {
  const application = useApplicationPlaces(groupId ?? "", false);
  return useAppAddresses(groupId ?? "", application, addressReaders);
}
