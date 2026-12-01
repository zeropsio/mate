import { offered } from "./addressAnswers.ts";
import type { AppAddress, VersionsFrom } from "./appAddresses.ts";

export function addressAt(list: ReadonlyArray<AppAddress>, host: string): AppAddress | undefined {
  return list.find((address) => address.host === host);
}

export function firstAddress(
  list: ReadonlyArray<AppAddress>,
  from: VersionsFrom,
): AppAddress | undefined {
  const offeredAddresses = list.filter(offered);
  if (from.kind === "panel") return addressAt(offeredAddresses, from.host);

  if (from.kind === "conversation") {
    const { draftHost, workspaceHost, mateProjectId } = from;
    const draft = draftHost === undefined ? undefined : addressAt(offeredAddresses, draftHost);
    if (draft?.kind === "draft") return draft;
    const workspace =
      workspaceHost === undefined ? undefined : addressAt(offeredAddresses, workspaceHost);
    if (workspace?.kind === "workspace") return workspace;
    const preview = offeredAddresses.find(
      (address) => address.kind === "preview" && address.mate?.projectId === mateProjectId,
    );
    if (preview !== undefined) return preview;
  }

  return (
    offeredAddresses.find((address) => address.place === "stage") ??
    offeredAddresses.find((address) => address.place === "production") ??
    offeredAddresses[0]
  );
}
