/**
 * The Browser tab's list of a Mate's sites (`mateAddresses`), grouped by where each one runs:
 * Draft, Preview, Stage, Production, then the tools beside the app (mailpit, adminer).
 *
 * Pure: no React, no store.
 */
import {
  addressRoleTitle,
  type AddressVersion,
  type MateAddress,
  type MateAddressRole,
} from "@t3tools/client-runtime/zerops/mateAddresses";
import { formatShortTimestamp } from "~/timestampFormat";

interface BrowserSiteRow {
  readonly address: MateAddress;
  /** The service's name; the group heading says the environment. */
  readonly name: string;
  readonly version: string | undefined;
}

interface BrowserSiteGroup {
  readonly key: MateAddressRole | "tools";
  readonly title: string;
  readonly rows: ReadonlyArray<BrowserSiteRow>;
}

const GROUPS: ReadonlyArray<{ readonly key: BrowserSiteGroup["key"]; readonly title: string }> = [
  { key: "draft", title: addressRoleTitle.draft },
  { key: "preview", title: addressRoleTitle.preview },
  { key: "stage", title: addressRoleTitle.stage },
  { key: "production", title: addressRoleTitle.production },
  { key: "tools", title: "Tools" },
];

export function browserSiteGroups(
  addresses: ReadonlyArray<MateAddress>,
): ReadonlyArray<BrowserSiteGroup> {
  return GROUPS.flatMap(({ key, title }) => {
    const rows = addresses
      .filter((address) => (address.role ?? "tools") === key)
      .map((address) => ({
        address,
        name: address.name,
        version: addressVersionLine(address.version, address.role),
      }));
    return rows.length === 0 ? [] : [{ key, title, rows }];
  });
}

/** Time on the ladder's version lines, in the reader's local time. */
export function addressTime(at: string | undefined, prefix = ""): string | undefined {
  const formatted = at === undefined ? "" : formatShortTimestamp(at, "24-hour");
  return formatted.length === 0 ? undefined : prefix + formatted.padStart(5, "0");
}

/** The title comes first so the pane can keep the standing visible when space is tight. */
export function addressVersionDetails(version: AddressVersion): ReadonlyArray<string | undefined> {
  switch (version.role) {
    case "draft":
      return [
        version.title,
        version.number === undefined ? undefined : `#${version.number}`,
        "temporary",
      ];
    case "preview": {
      const { standing } = version;
      switch (standing.kind) {
        case "version":
          return standing.has === undefined
            ? []
            : [
                standing.has.title,
                `version ${standing.has.version}`,
                addressTime(standing.has.at, "accepted "),
              ];
        case "work":
          return [standing.title, "built while working", "not accepted"];
        case "birth":
          return [undefined, "nothing accepted yet"];
        case "unpassed":
          return standing.failed ? [undefined, "did not pass", addressTime(standing.at)] : [];
        case "unknown":
          return [];
      }
    }
    case "stage":
      return [version.title, addressTime(version.at, "merged ")];
    case "production":
      return version.outside
        ? [undefined, "outside Mate"]
        : [version.release, addressTime(version.at)];
  }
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
