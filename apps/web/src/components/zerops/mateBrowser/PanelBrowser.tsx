import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import { copyFollowOf } from "@t3tools/client-runtime/data/projections/work";
import type { AddressCopy } from "@t3tools/client-runtime/zerops/addressFirst";
import type { CopyFollow } from "@t3tools/client-runtime/zerops/changeSites";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";

import { useRightPanelStore, type RightPanelSurface } from "~/rightPanelStore";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { MateBrowser } from "./MateBrowser";
import { tabCopy } from "./mateBrowser.logic";

const NO_FOLLOW = Atom.make<CopyFollow | undefined>(undefined);

/** Where the Draft the browser was opened on runs now (`copyFollowOf`); none while unread. */
function useCopyFollow(groupId: string | undefined, copy: AddressCopy | undefined) {
  const orgId = useAccountOrgId();
  const number = copy?.number;
  const part = copy?.part;
  const key = useMemo(
    () =>
      orgId === null || groupId === undefined || number === undefined
        ? null
        : { orgId, appId: groupId, number, part },
    [groupId, number, orgId, part],
  );
  return useProjection(copyFollowOf, key, NO_FOLLOW);
}

/**
 * The side panel's browser, kept mounted while another tab is shown so its page keeps its place.
 * Its switch shows another address in the same tab, which keeps the Draft copy it serves, if any
 * (`tabCopy`), as every tab does.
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
  const { openSite, keepCopy } = useRightPanelStore.getState();
  const surface = surfaces.find((each) => each.kind === "browser");
  const browser = surface?.kind === "browser" ? surface : undefined;
  const copy = browser === undefined ? undefined : tabCopy(browser, addresses);
  const follow = useCopyFollow(groupId, copy);
  // Whoever opened the tab, it keeps the copy its address serves, to follow it once it is gone.
  const url = browser?.url;
  const kept = browser?.copy === undefined ? copy : undefined;
  useEffect(() => {
    if (url !== undefined && kept !== undefined) keepCopy(url, kept);
  }, [keepCopy, kept, url]);
  if (surface?.kind !== "browser") return null;
  return (
    <div className={surface.id === activeSurfaceId ? "h-full min-h-0" : "hidden"}>
      <MateBrowser
        addresses={addresses}
        from={from}
        groupId={groupId}
        onShow={(shown) => openSite(threadRef, shown)}
        read={read}
        url={surface.url}
        copy={copy}
        follow={follow}
      />
    </div>
  );
}
