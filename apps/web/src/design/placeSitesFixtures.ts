import {
  appAddresses,
  appPlaceVersions,
  type AppAddressesInput,
} from "@t3tools/client-runtime/zerops";
import { workMoment as formatMoment } from "~/components/zerops/work/workTime";
export function harnessPlaceVersion(place: AppAddressesInput["places"][number]) {
  const places = [place];
  return {
    addresses: appAddresses({ places, mates: [], services: {}, formatMoment }),
    addressVersion: appPlaceVersions({ places, formatMoment })[0],
  };
}
