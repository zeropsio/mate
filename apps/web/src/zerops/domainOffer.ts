import type { AddressDomain } from "@t3tools/client-runtime/data";

/** A pending domain is visible to readers. Starting one requires a complete address read and the write offer. */
export function domainOffer({
  lacksOwnDomain,
  manageAddresses,
  runEnded,
  face,
}: {
  readonly lacksOwnDomain: boolean;
  readonly manageAddresses: boolean;
  readonly runEnded: boolean;
  readonly face: AddressDomain["face"] | undefined;
}): "ending" | "line" | "none" {
  if (face !== undefined) return face === "live" ? "none" : "line";
  if (!lacksOwnDomain || !manageAddresses) return "none";
  return runEnded ? "ending" : "line";
}
