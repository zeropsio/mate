import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import { copyFollowOf } from "@t3tools/client-runtime/data/projections/work";
import type { AddressCopy } from "@t3tools/client-runtime/zerops/addressFirst";
import type { CopyFollow } from "@t3tools/client-runtime/zerops/changeSites";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";

import { useRightPanelStore } from "~/rightPanelStore";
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
 * The App place's browser: the page of the version heading the panel. Its bar switches only that
 * version's own addresses; the head switches the version. A page opened on a Draft's copy keeps
 * that copy (`tabCopy`), whoever opened it, to follow the Draft once the copy is gone.
 */
export function PanelBrowser({
  threadRef,
  page,
  addresses,
  read,
  from,
  groupId,
}: {
  readonly threadRef: ScopedThreadRef;
  /** The page shown, and the copy it was opened on, if any. */
  readonly page: { readonly url: string; readonly copy?: AddressCopy | undefined };
  /** The conversation's browser list (`browserAddressList`). */
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly read: AppAddressesRead;
  readonly from: VersionsFrom;
  readonly groupId: string | undefined;
}) {
  const { openSite, keepCopy } = useRightPanelStore.getState();
  const copy = tabCopy(
    page.copy === undefined ? { url: page.url } : { url: page.url, copy: page.copy },
    addresses,
  );
  const follow = useCopyFollow(groupId, copy);
  // Whoever opened it, it keeps the copy its address serves, to follow it once it is gone.
  const kept = page.copy === undefined ? copy : undefined;
  useEffect(() => {
    if (kept !== undefined) keepCopy(page.url, kept);
  }, [keepCopy, kept, page.url]);
  return (
    <MateBrowser
      addresses={addresses}
      copy={copy}
      follow={follow}
      from={from}
      groupId={groupId}
      onShow={(shown) => openSite(threadRef, shown)}
      read={read}
      switches="addresses"
      url={page.url}
    />
  );
}
