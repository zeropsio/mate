/**
 * The organization's tier tags, read while a screen shows them and kept from there.
 */
import { orgTierTags, type OrgTierTagsRead } from "@t3tools/client-runtime/data";
import type { HqTierTagsRequest } from "@t3tools/shared/hqTierTags";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo } from "react";

import { useSettingsReadHost } from "./accountSettingsReads";
import { tierTagsRow, tierWordsRequest } from "./tierTags.logic";
import { useAccountOrgId, useAccountStoreForAdapters } from "./ZeropsAccountData";

const UNREAD = Atom.make<OrgTierTagsRead>({ tags: { state: "unread" }, action: { kind: "idle" } });

export type { TierTagsRow, TierTagsShown } from "./tierTags.logic";

/** The row as `admin` (an Owner or Admin) sees it, its save, a request for changed words, and a read again. */
export function useOrgTierTags(admin: boolean) {
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("tierTags");
  const key = useMemo(() => (orgId === null ? null : { orgId }), [orgId]);
  const read = useAtomValue(
    store === null || key === null ? UNREAD : store.data.project(orgTierTags, key),
  );
  useEffect(() => {
    if (host !== null && key !== null) return host.demand(key);
  }, [host, key]);
  return {
    row: tierTagsRow(read, admin),
    wordsRequest: tierWordsRequest,
    save: (request: HqTierTagsRequest) => {
      if (host !== null && key !== null) void host.save(key, request);
    },
    again: () => {
      if (host !== null && key !== null) host.again(key);
    },
  };
}
