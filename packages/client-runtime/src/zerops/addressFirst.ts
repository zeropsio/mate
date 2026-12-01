import { offered } from "./addressAnswers.ts";
import type { AppAddress, VersionsFrom } from "./appAddresses.ts";
import { isBrowsableUrl } from "./mateParts.ts";

export function addressAt(list: ReadonlyArray<AppAddress>, host: string): AppAddress | undefined {
  return list.find((address) => address.host === host);
}

/** A site link names an address by host and keeps its own path, scheme and port. */
export function addressAtUrl(list: ReadonlyArray<AppAddress>, url: string): AppAddress | undefined {
  if (!isBrowsableUrl(url)) return undefined;
  return addressAt(list, new URL(url).hostname);
}

export function firstAddress(
  list: ReadonlyArray<AppAddress>,
  _from: VersionsFrom,
): AppAddress | undefined {
  return list.find(offered);
}
