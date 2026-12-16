import type { AppAddress, VersionsFrom } from "./placeAddresses.ts";
import { isBrowsableUrl } from "./mateParts.ts";

export function addressAt(list: ReadonlyArray<AppAddress>, host: string): AppAddress | undefined {
  return list.find((address) => address.host === host);
}

/** A site link names an address by host and keeps its own path, scheme and port. */
export function addressAtUrl(list: ReadonlyArray<AppAddress>, url: string): AppAddress | undefined {
  if (!isBrowsableUrl(url)) return undefined;
  return addressAt(list, new URL(url).hostname);
}

/**
 * The address a place of the application is named at and opened at: its first open one, in the
 * order its project's addresses stand (`applicationPlaces`: own domains first, then a service named
 * `web`, then by service and port). Open site and a release's Live step both name it. It is the
 * first open one, so it can move while a release opens its parts one by one: no source says which
 * part is the application's front door yet (HQ keeping the one the setup declares is its own seam
 * change), and until one does, this order is the guess.
 */
export function placeAddress<A extends { readonly open: boolean }>(
  list: ReadonlyArray<A>,
): A | undefined {
  return list.find(({ open }) => open);
}

export function firstAddress(
  list: ReadonlyArray<AppAddress>,
  from: VersionsFrom,
): AppAddress | undefined {
  const openAddresses = list.filter(({ open }) => open);
  if (from.kind === "panel") return addressAt(openAddresses, from.host);

  if (from.kind === "conversation") {
    const { draftHost, mateProjectId } = from;
    const draft = draftHost === undefined ? undefined : addressAt(openAddresses, draftHost);
    if (draft?.kind === "draft") return draft;
    const preview = openAddresses.find(
      (address) => address.kind === "preview" && address.mate?.projectId === mateProjectId,
    );
    if (preview !== undefined) return preview;
  }

  // A Stage or Production stands at the address its people open alone (`applicationPlaces` marks
  // it): another part's is never the place's. With none open, a Mate's own address.
  const doors = openAddresses.filter(({ frontDoor }) => frontDoor === true);
  return (
    doors.find(({ place }) => place === "stage") ??
    doors.find(({ place }) => place === "production") ??
    openAddresses.find(({ place }) => place !== "stage" && place !== "production")
  );
}

/**
 * The address people open at a place, open or not yet, as `applicationPlaces` marks it
 * (`PublicAddress.frontDoor`); none where the place names no part.
 */
export function frontDoorOf<Address extends { readonly frontDoor?: true }>(
  addresses: ReadonlyArray<Address>,
): Address | undefined {
  return addresses.find(({ frontDoor }) => frontDoor === true);
}

/** The address people open at a place once it answers (`frontDoorOf`); none before. */
export function openFrontDoor<
  Address extends { readonly frontDoor?: true; readonly open: boolean },
>(addresses: ReadonlyArray<Address>): Address | undefined {
  const door = frontDoorOf(addresses);
  return door?.open === true ? door : undefined;
}
