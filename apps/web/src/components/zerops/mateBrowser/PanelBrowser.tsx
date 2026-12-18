import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import type { ScopedThreadRef } from "@t3tools/contracts";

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
  read,
  from,
  groupId,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly surfaces: readonly RightPanelSurface[];
  readonly activeSurfaceId: string | null;
  /** What it shows: the conversation's browser list (`browserAddressList`). */
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly read: AppAddressesRead;
  readonly from: VersionsFrom;
  readonly groupId: string | undefined;
}) {
  const surface = surfaces.find((each) => each.kind === "browser");
  if (surface?.kind !== "browser") return null;
  return (
    <div className={surface.id === activeSurfaceId ? "h-full min-h-0" : "hidden"}>
      <MateBrowser
        addresses={addresses}
        from={from}
        groupId={groupId}
        onShow={(url) => useRightPanelStore.getState().openSite(threadRef, url)}
        read={read}
        url={surface.url}
        copy={surface.copy}
      />
    </div>
  );
}
