import { offered } from "./addressAnswers.ts";
import type { AddressPlace, AppAddress } from "./appAddresses.ts";
import { addressRoleTitle } from "./mateAddresses.ts";

const places = ["production", "stage", "preview", "draft", "tools"] as const;
type GroupPlace = AddressPlace | "tools";

export function addressGroups(addresses: ReadonlyArray<AppAddress>) {
  const rowsByPlace = new Map<GroupPlace, Array<AppAddress>>();
  for (const address of addresses) {
    if (!offered(address)) continue;
    const place = address.place ?? "tools";
    const rows = rowsByPlace.get(place);
    if (rows === undefined) rowsByPlace.set(place, [address]);
    else rows.push(address);
  }
  return places.flatMap((place) => {
    const rows = rowsByPlace.get(place);
    return rows === undefined
      ? []
      : [{ place, title: place === "tools" ? "Tools" : addressRoleTitle[place], rows }];
  });
}
