/**
 * A member's take-over reads and writes through the account. The member's open page lists the
 * integration tokens they minted that prevent Zerops from removing them.
 */
import {
  memberTakeOver,
  projectsGrants,
  type MemberTakeOverRead,
  type ProjectGrantsRead,
} from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";

import { useSettingsReadHost } from "./accountSettingsReads";
import { useAccountOrgId, useAccountStoreForAdapters, useProjection } from "./ZeropsAccountData";

/** Who has what in each project whose Mate key is taken over, by project id. */
export type TakeOverGrants = Readonly<Record<string, ProjectGrantsRead>>;

const UNREAD_GRANTS = Atom.make<TakeOverGrants>({});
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
  const projectIds = useMemo(
    () =>
      read.list.state === "known"
        ? read.list.list.items
            .filter((item) => item.inUse && item.kind === "mate-key")
            .map((item) => item.projectId)
        : [],
    [read.list],
  );
  const grants = useProjection(
    projectsGrants,
    orgId === null || projectIds.length === 0 ? null : { orgId, projectIds },
    UNREAD_GRANTS,
  );
  return {
    read,
    grants,
    replace: (tokenId: string, ownerUserId?: string) => {
      if (host !== null && key !== null) void host.replace(key, tokenId, ownerUserId);
    },
    again: () => {
      if (host !== null && key !== null) host.again(key);
    },
  };
}
