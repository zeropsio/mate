import type { PlaceAddresses } from "@t3tools/client-runtime/data";
import type { ComponentProps } from "react";

import { AddressesSheet, type OwnIpv4Offer } from "~/components/zerops/addresses/AddressesSheet";

import fixtures from "./addresses.fixtures";
import states from "./addresses.states";
import { defineFlow } from "./mount";

type Shown =
  | `place:${PlaceAddresses["state"]}`
  | `domain:${PlaceAddresses["domains"][number]["face"]}`
  | `ports:${PlaceAddresses["portsState"]}`
  | `port:${PlaceAddresses["ports"][number]["face"]}`
  | `ipv4:${OwnIpv4Offer["state"]}`;

export default defineFlow<
  (typeof states.states)[number],
  ComponentProps<typeof AddressesSheet>,
  Shown
>(states, {
  view: AddressesSheet,
  frame: "page",
  states: fixtures,
});
