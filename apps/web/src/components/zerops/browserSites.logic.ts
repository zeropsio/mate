import { addressVersionParts, type AppAddress } from "@t3tools/client-runtime/zerops";
import {
  addressRoleTitle,
  type AddressVersion,
  type MateAddress,
  type MateAddressRole,
} from "@t3tools/client-runtime/zerops/mateAddresses";
import { formatShortTimestamp } from "~/timestampFormat";

/** Time on the ladder's version lines, in the reader's local time. */
export function addressTime(at: string | undefined, prefix = ""): string | undefined {
  const formatted = at === undefined ? "" : formatShortTimestamp(at, "24-hour");
  return formatted.length === 0 ? undefined : prefix + formatted.padStart(5, "0");
}

/** The title comes first so the pane can keep the standing visible when space is tight. */
export function addressVersionDetails(version: AddressVersion): ReadonlyArray<string | undefined> {
  return addressVersionParts(version, addressTime);
}

export function addressVersionLine(version: AddressVersion): string;
export function addressVersionLine(
  version: AddressVersion | undefined,
  role?: MateAddressRole,
): string | undefined;
export function addressVersionLine(
  version: AddressVersion | undefined,
  role = version?.role,
): string | undefined {
  return role === undefined
    ? undefined
    : [addressRoleTitle[role], ...(version === undefined ? [] : addressVersionDetails(version))]
        .filter(Boolean)
        .join(" · ");
}

export function panelAddress(address: AppAddress & Pick<MateAddress, "version">) {
  return { ...address, role: address.place, name: address.part ?? address.host };
}

/** A site tab may be opened at a path of a listed address, for example from a chat link. */
export function addressForSite(
  addresses: ReadonlyArray<MateAddress>,
  url: string,
): MateAddress | undefined {
  const exact = addresses.find((address) => address.url === url);
  if (exact !== undefined) return exact;
  const origin = URL.parse(url)?.origin;
  return origin === undefined
    ? undefined
    : addresses.find((address) => URL.parse(address.url)?.origin === origin);
}
