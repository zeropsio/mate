/**
 * Settings reads the organization's activity through the account, one page at a time.
 * Each page stays demanded while the screen shows it.
 */
import { activityPage, type ActivityPageRead } from "@t3tools/client-runtime/data";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useRef } from "react";

import { hqNavigationAtom } from "~/state/zerops";
import { useSettingsReadHost } from "./accountSettingsReads";
import { useZeropsSessionOptional } from "./sessionContext";
import { useAccountOrgId, useAccountStoreForAdapters } from "./ZeropsAccountData";

const UNREAD: ActivityPageRead = { state: "unread" };

/**
 * Whether the person's role reads no activity: an owner and an admin alone do. The role is the one
 * Zerops last said, so it turns while the page is open; one not said yet withholds nothing.
 */
export function useActivityWithheld(): boolean {
  const role = useZeropsSessionOptional()?.activeOrganization?.roleCode;
  return role !== undefined && !mayReadBilling(role);
}

/** The name of a project of the organization by its id, as its navigation says it. */
export function useApplicationName(): (id: string) => string | undefined {
  const apps = useAtomValue(hqNavigationAtom, ({ structure }) => structure?.apps);
  return useCallback((id) => apps?.find((app) => app.id === id)?.name, [apps]);
}

/** Whose activity a screen shows: what people did, or everything. */
export type ActivityShow = "people" | "everything";

/**
 * Reads the newest page again as Activity opens or turns to the other view: settings hold it read
 * ahead, or from its last showing, before what was done since. Called after `useActivityPages`, whose demand it asks again.
 */
export function useActivityOpened(show: ActivityShow): void {
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("activity");
  useEffect(() => {
    if (host !== null && orgId !== null) host.opened({ orgId, show, before: null });
  }, [host, orgId, show]);
}

/** The pages requested by this view, newest first, read while it draws them. */
export function useActivityPages(show: ActivityShow, cursors: ReadonlyArray<string | null>) {
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("activity");
  const keys = useMemo(
    () => (orgId === null ? [] : cursors.map((before) => ({ orgId, show, before }))),
    [orgId, show, cursors],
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
      if (host !== null && orgId !== null) host.again({ orgId, show, before });
    },
  };
}
