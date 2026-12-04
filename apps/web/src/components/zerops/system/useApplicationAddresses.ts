import { useAppAddresses } from "~/zerops/useAppAddresses";
import { addressTime } from "../browserSites.logic";
import { environmentTitle } from "../place/place.logic";

const addressReaders = {
  stageTitle: (name: string) => environmentTitle("stage", name),
  formatMoment: addressTime,
};

/** The application window and chat panel use the same address evidence. */
export function useApplicationAddresses(
  groupId: string | undefined,
  application: Parameters<typeof useAppAddresses>[1],
  context?: Parameters<typeof useAppAddresses>[3],
) {
  return useAppAddresses(groupId, application, addressReaders, context);
}
