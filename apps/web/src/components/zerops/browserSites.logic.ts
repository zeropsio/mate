import { addressVersionParts } from "@t3tools/client-runtime/zerops";
import {
  addressRoleTitle,
  type AddressVersion,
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
