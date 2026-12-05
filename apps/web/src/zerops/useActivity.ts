/**
 * Settings reads the organization's activity through the account, one page at a time.
 * Each page stays demanded while the screen shows it.
 */
import { activityPage, type ActivityPageRead } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useRef } from "react";

import { useSettingsReadHost } from "./accountSettingsReads";
import { useAccountOrgId, useAccountStoreForAdapters } from "./ZeropsAccountData";

const UNREAD: ActivityPageRead = { state: "unread" };

/** The pages requested by this view, newest first, read while it draws them. */
export function useActivityPages(cursors: ReadonlyArray<string | null>) {
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("activity");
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
