import type { ChangePlace } from "./changeSites.ts";
import type { AddressPlace, AppAddress, VersionsFrom } from "./placeAddresses.ts";
import { isBrowsableUrl } from "./mateParts.ts";

/** Any place an address opens from: an address's, a change part's, a place row's. */
export type OpeningPlace = AddressPlace | ChangePlace | "dev";

/**
 * Whether Mate's browser frames an address of `place` beside the chat: Draft, Preview and Stage
 * allow framing from Mate's origins (zcp's preview-pane rule), Production never. It keeps the
 * app's strict framing and its address is the person's real site, so every press opens it at that
 * address in a new tab and says so.
 */
export const framedPlace = (place: OpeningPlace): boolean => place !== "production";

/** Zerops routes each public path on a domain. A root route keeps the domain as its key. */
export function addressRoute(url: string) {
  if (!isBrowsableUrl(url)) return undefined;
  const { hostname: host, pathname } = new URL(url);
  return { host, key: pathname === "/" ? host : host + pathname, url } as const;
}

export function addressAt(list: ReadonlyArray<AppAddress>, key: string): AppAddress | undefined {
  return list.find((address) => address.key === key);
}

/**
 * The copy of a change an address serves now, its Draft's or its Preview: its change, for a pooled
 * copy that copy's acquisition, and the part it serves. A browser opened on either is that Draft's:
 * it shows the host while the host still serves that copy, and then follows the change's part to
 * where it runs next (`copyFollow`).
 */
export interface AddressCopy {
  readonly number: number;
  readonly acquiredAt?: string;
  readonly part?: string;
}

export function addressCopy(address: AppAddress): AddressCopy | undefined {
  if ((address.kind !== "draft" && address.kind !== "preview") || address.change === undefined)
    return undefined;
  const { number, acquiredAt, part } = address.change;
  return {
    number,
    ...(acquiredAt === undefined ? {} : { acquiredAt }),
    ...(part === undefined ? {} : { part }),
  };
}

declare const selected: unique symbol;

/** The page and the copy that the person chose together, before the next address read. */
export interface BrowserDestination {
  readonly [selected]: true;
  readonly url: string;
  readonly copy?: AddressCopy;
}

export function browserDestination(address: AppAddress): BrowserDestination {
  const copy = addressCopy(address);
  return { url: address.url, ...(copy === undefined ? {} : { copy }) } as BrowserDestination;
}

/**
 * Whether the address still serves the copy: the same change and, for a pooled copy, the same lease
 * acquisition, since a pool hands its host out again, to another change or to the same one anew.
 * The one answer a chat link's handover and the browser opened on a copy both read.
 */
export function servesCopy(address: AppAddress, copy: AddressCopy): boolean {
  const served = addressCopy(address);
  if (served === undefined || served.number !== copy.number) return false;
  if (copy.acquiredAt === undefined) return true;
  return (
    served.acquiredAt !== undefined &&
    (served.acquiredAt === copy.acquiredAt ||
      Date.parse(served.acquiredAt) === Date.parse(copy.acquiredAt))
  );
}

/** A page belongs to the longest public path prefix on its exact hostname. */
export function addressAtUrl(list: ReadonlyArray<AppAddress>, url: string): AppAddress | undefined {
  const page = addressRoute(url);
  if (page === undefined) return undefined;
  let match: AppAddress | undefined;
  for (const address of list) {
    if (address.host !== page.host || !page.key.startsWith(address.key)) continue;
    if (match === undefined || address.key.length > match.key.length) match = address;
  }
  return match;
}

export function firstAddress(
  list: ReadonlyArray<AppAddress>,
  from: VersionsFrom,
): AppAddress | undefined {
  const openAddresses = list.filter(({ open }) => open);
  if (from.kind === "panel") return addressAt(openAddresses, from.host);

  if (from.kind === "conversation") {
    const { draftKey, mateProjectId } = from;
    const draft = draftKey === undefined ? undefined : addressAt(openAddresses, draftKey);
    if (draft?.kind === "draft") return draft;
    const preview = openAddresses.find(
      (address) => address.kind === "preview" && address.mate?.projectId === mateProjectId,
    );
    if (preview !== undefined) return preview;
  }

  // A Stage or Production stands at the address its people open alone (`applicationPlaces` marks
  // it): another part's is never the place's. With none open, the conversation's own Mate's
  // address, never a colleague's preview or Draft; from anywhere else, none.
  const doors = openAddresses.filter(({ frontDoor }) => frontDoor === true);
  return (
    doors.find(({ place }) => place === "stage") ??
    doors.find(({ place }) => place === "production") ??
    (from.kind === "conversation"
      ? openAddresses.find(
          ({ place, mate }) =>
            place !== "stage" && place !== "production" && mate?.projectId === from.mateProjectId,
        )
      : undefined)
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
