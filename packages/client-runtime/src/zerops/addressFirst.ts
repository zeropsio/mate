import { isOpen } from "./addressAnswers.ts";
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
  from: VersionsFrom,
): AppAddress | undefined {
  const openAddresses = list.filter(isOpen);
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

  return (
    openAddresses.find((address) => address.place === "stage") ??
    openAddresses.find((address) => address.place === "production") ??
    openAddresses[0]
  );
}
