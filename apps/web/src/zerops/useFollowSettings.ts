/**
 * A level's follow settings, read while a screen shows them and written from there.
 */
import { followSettings, type FollowRead } from "@t3tools/client-runtime/data";
import type { HqFollowLevel, HqFollowRequest } from "@t3tools/shared/hqFollow";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo } from "react";

import { useSettingsReadHost } from "./accountSettingsReads";
import { followRows } from "./follow.logic";
import { usePersonNames } from "./useZeropsMateOwners";
import { useAccountOrgId, useAccountStoreForAdapters } from "./ZeropsAccountData";

const UNREAD = Atom.make<FollowRead>({ follow: { state: "unread" }, action: { kind: "idle" } });

/** The level's rows, their save and a read again; `null` reads nothing (a Mate with no project). */
export function useFollowSettings(level: HqFollowLevel | null) {
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("follow");
  const nameOf = usePersonNames(orgId ?? undefined);
  // A level is a fresh object on each render: its parts are its identity.
  const name = level?.level ?? null;
  const holder =
    level?.level === "application" ? level.appId : level?.level === "mate" ? level.projectId : null;
  const key = useMemo(() => {
    if (orgId === null || name === null) return null;
    if (name === "organisation") return { orgId, level: name };
    if (holder === null) return null;
    return name === "application"
      ? { orgId, level: name, appId: holder }
      : { orgId, level: name, projectId: holder };
  }, [orgId, name, holder]);
  const read = useAtomValue(
    store === null || key === null ? UNREAD : store.data.project(followSettings, key),
  );
  useEffect(() => {
    if (host !== null && key !== null) return host.demand(key);
  }, [host, key]);
  const again = useCallback(() => {
    if (host !== null && key !== null) host.again(key);
  }, [host, key]);
  return {
    rows: followRows(read, level?.level ?? "organisation", nameOf),
    save: (request: HqFollowRequest) => {
      if (host !== null && key !== null) void host.save(key, request);
    },
    again,
  };
}
