import { offered } from "./addressAnswers.ts";
import type { AppAddress, VersionsFrom } from "./appAddresses.ts";

export function addressAt(list: ReadonlyArray<AppAddress>, host: string): AppAddress | undefined {
  return list.find((address) => address.host === host);
}

export function firstAddress(
  list: ReadonlyArray<AppAddress>,
  _from: VersionsFrom,
): AppAddress | undefined {
  return list.find(offered);
}
