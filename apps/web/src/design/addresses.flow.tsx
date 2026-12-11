import type { PlaceAddresses } from "@t3tools/client-runtime/data/projections/place";
import {
  AddressesPage,
  type AddressesPageProps,
  type OwnIpv4Offer,
} from "~/components/zerops/addresses/AddressesPage";

import fixtures from "./addresses.fixtures";
import states from "./addresses.states";
import { defineFlow } from "./mount";

type Shown =
  | `place:${PlaceAddresses["state"]}`
  | `domain:${PlaceAddresses["domains"][number]["face"]}`
  | `ports:${PlaceAddresses["portsState"]}`
  | `port:${PlaceAddresses["ports"][number]["face"]}`
  | `ipv4:${OwnIpv4Offer["state"]}`;

export default defineFlow<(typeof states.states)[number], AddressesPageProps, Shown>(states, {
  view: AddressesPage,
  frame: "page",
  states: fixtures,
});
