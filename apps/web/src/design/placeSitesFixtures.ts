/**
 * A harness place's addresses and version, as the place line reads them.
 *
 * Fixtures only. Nothing here ships.
 */
import { placeAddressLines, type AppAddressesInput } from "@t3tools/client-runtime/data";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { addressTime } from "~/components/zerops/browserSites.logic";

/** Harness pages read moments on the default clock. */
const harnessTime = addressTime(DEFAULT_CLIENT_SETTINGS.timestampFormat);

type HarnessPlace = AppAddressesInput["places"][number];
type HarnessDoor = Omit<HarnessPlace["addresses"][number], "state" | "answers">;
type Unrouted<Place> = Place extends HarnessPlace
  ? Omit<Place, "addresses"> & { readonly addresses: ReadonlyArray<HarnessDoor> }
  : never;

/** A harness place routed live at its addresses, its services unread (`applicationPlaces`). */
export function harnessPlaceVersion(place: Unrouted<HarnessPlace>) {
  const places: ReadonlyArray<HarnessPlace> = [
    {
      ...place,
      addresses: place.addresses.map((address) => ({
        ...address,
        state: "live" as const,
        answers: "unknown" as const,
      })),
    } as HarnessPlace,
  ];
  const { addresses, versions } = placeAddressLines({
    places,
    mates: [],
    services: {},
    formatMoment: harnessTime,
  });
  return { addresses, addressVersion: versions[0] };
}
