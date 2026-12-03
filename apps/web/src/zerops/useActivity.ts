/**
 * The organization's activity as the Settings page reads it, a page at a time through the account
 * (`makeActivity`): a page is read while the screen that shows it stays open.
 */
import {
  activityPage,
  makeActivity,
  type AccountStore,
  type ActivityPageRead,
} from "@t3tools/client-runtime/data";
import type { HqApi } from "@t3tools/client-runtime/zerops/hq";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useRef } from "react";

import { useOfficialHq } from "./accountHq";
import { onAccountLifetimeClose } from "./accountLifetime";
import { useAccountOrgId, useAccountStoreForAdapters } from "./ZeropsAccountData";

const hosts = new WeakMap<AccountStore, WeakMap<HqApi, ReturnType<typeof makeActivity>>>();
function hostFor(store: AccountStore, api: HqApi) {
  let byApi = hosts.get(store);
  if (byApi === undefined) {
    byApi = new WeakMap();
    hosts.set(store, byApi);
  }
  let host = byApi.get(api);
  if (host === undefined) {
    host = makeActivity({ store, api });
    byApi.set(api, host);
    onAccountLifetimeClose(host.close);
  }
  return host;
}

const UNREAD: ActivityPageRead = { state: "unread" };

/** The pages requested by this view, newest first, read while it draws them. */
export function useActivityPages(cursors: ReadonlyArray<string | null>) {
  const hq = useOfficialHq();
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const host = hq === null || store === null ? null : hostFor(store, hq.api);
  const keys = useMemo(
    () => (orgId === null ? [] : cursors.map((before) => ({ orgId, before }))),
    [orgId, cursors],
  );
  const pages = useAtomValue(
    useMemo(
      () =>
        Atom.make((get) =>
          store === null || keys.length === 0
            ? [{ before: null, read: UNREAD }]
            : keys.map((key) => ({
                before: key.before,
                read: get(store.data.project(activityPage, key)),
              })),
        ),
      [store, keys],
    ),
  );

  const held = useRef<Array<() => void>>([]);
  useEffect(() => {
    // Keep already drawn pages held when an older page is added.
    const releases = host === null ? [] : keys.map(host.demand);
    held.current.forEach((release) => release());
    held.current = releases;
  }, [host, keys]);
  useEffect(
    () => () => {
      held.current.forEach((release) => release());
      held.current = [];
    },
    [],
  );

  return {
    pages,
    again: (before: string | null) => {
      if (host !== null && orgId !== null) host.again({ orgId, before });
    },
  };
}
