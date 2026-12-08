import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useMemo } from "react";

import { useRightPanelStore, type RightPanelSurface } from "~/rightPanelStore";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { MateBrowser } from "./MateBrowser";

/**
 * The side panel's browser, kept mounted while another tab is shown so its page keeps its place.
 * Its switch shows another address in the same tab.
 */
export function PanelBrowser({
  threadRef,
  surfaces,
  activeSurfaceId,
  addresses,
  crewCopies = [],
  read,
  from,
  groupId,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly surfaces: readonly RightPanelSurface[];
  readonly activeSurfaceId: string | null;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly crewCopies?: ReadonlyArray<AppAddress>;
  readonly read: AppAddressesRead;
  readonly from: VersionsFrom;
  readonly groupId: string | undefined;
}) {
  const surface = surfaces.find((each) => each.kind === "browser");
  const listed = useMemo(
    () => [
      ...addresses,
      ...crewCopies.filter(({ host }) => !addresses.some((address) => address.host === host)),
    ],
    [addresses, crewCopies],
  );
  if (surface?.kind !== "browser") return null;
  return (
    <div className={surface.id === activeSurfaceId ? "h-full min-h-0" : "hidden"}>
      <MateBrowser
        addresses={listed}
        from={from}
        groupId={groupId}
        onShow={(url) => useRightPanelStore.getState().openSite(threadRef, url)}
        read={read}
        url={surface.url}
      />
    </div>
  );
}
