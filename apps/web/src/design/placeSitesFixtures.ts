import {
  appAddresses,
  appPlaceVersions,
  type AppAddressesInput,
} from "@t3tools/client-runtime/zerops";
import { addressTime } from "~/components/zerops/browserSites.logic";
export function harnessPlaceVersion(place: AppAddressesInput["places"][number]) {
  const places = [place];
  return {
    addresses: appAddresses({ places, mates: [], services: {}, addressTime }),
    addressVersion: appPlaceVersions({ places, addressTime })[0],
  };
}
