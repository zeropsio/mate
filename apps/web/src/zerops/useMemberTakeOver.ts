/**
 * A member's take-over reads and writes through the account. The member's open page lists the
 * integration tokens they minted that prevent Zerops from removing them.
 */
import { memberTakeOver, type MemberTakeOverRead } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";

import { useSettingsReadHost } from "./accountSettingsReads";
import { useAccountOrgId, useAccountStoreForAdapters } from "./ZeropsAccountData";

const UNREAD = Atom.make<MemberTakeOverRead>({
  list: { state: "unread" },
  action: { kind: "idle" },
  replacing: {},
});

/** The member's tokens to take over, read while `userId` is given; replaced one by one from here. */
export function useMemberTakeOver(userId: string | undefined) {
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("takeOver");
  const key = useMemo(
    () => (orgId === null || userId === undefined ? null : { orgId, userId }),
    [orgId, userId],
  );
  const read = useAtomValue(
    store === null || key === null ? UNREAD : store.data.project(memberTakeOver, key),
  );
  useEffect(() => {
    if (host !== null && key !== null) return host.demand(key);
  }, [host, key]);
  return {
    read,
    replace: (tokenId: string, ownerUserId?: string) => {
      if (host !== null && key !== null) void host.replace(key, tokenId, ownerUserId);
    },
    again: () => {
      if (host !== null && key !== null) host.again(key);
    },
  };
}
