import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import { copyFollowOf } from "@t3tools/client-runtime/data/projections/work";
import {
  addressAtUrl,
  addressCopy,
  type AddressCopy,
} from "@t3tools/client-runtime/zerops/addressFirst";
import type { CopyFollow } from "@t3tools/client-runtime/zerops/changeSites";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useRightPanelStore, type RightPanelSurface } from "~/rightPanelStore";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { MateBrowser } from "./MateBrowser";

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
 * Its switch shows another address in the same tab, naming the Draft copy it serves, if any, as a
 * link to it does (`linkOpening`).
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
  const copy = surface?.kind === "browser" ? surface.copy : undefined;
  const follow = useCopyFollow(groupId, copy);
  if (surface?.kind !== "browser") return null;
  return (
    <div className={surface.id === activeSurfaceId ? "h-full min-h-0" : "hidden"}>
      <MateBrowser
        addresses={addresses}
        from={from}
        groupId={groupId}
        onShow={(url) => {
          const address = addressAtUrl(addresses, url);
          useRightPanelStore
            .getState()
            .openSite(threadRef, url, address === undefined ? undefined : addressCopy(address));
        }}
        read={read}
        url={surface.url}
        copy={copy}
        follow={follow}
      />
    </div>
  );
}
