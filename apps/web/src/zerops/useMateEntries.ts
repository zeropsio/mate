import { useAtomValue } from "@effect/atom-react";
import { mateEntriesChain, mateEntriesPage } from "@t3tools/client-runtime/data";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useRef } from "react";
import { useAccountOrgId, useAccountStoreForAdapters } from "./accountData";
import { useSettingsReadHost } from "./accountSettingsReads";
import { useMineMates } from "./mateScope";

export function useMateEntriesMine(projectId: string): boolean | undefined {
  return useMineMates()?.includes(projectId);
}

export function useMateEntries(projectId: string, count: number) {
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("mateEntries");
  const mine = useMateEntriesMine(projectId);
  const { pages, cursors } = useAtomValue(
    useMemo(
      () =>
        Atom.make((get) => {
          const previous = Option.getOrUndefined(get.self<ReturnType<typeof mateEntriesChain>>());
          return mateEntriesChain(
            count,
            (before) =>
              store === null || orgId === null
                ? { state: "unread" }
                : get(store.data.project(mateEntriesPage, { orgId, projectId, before })),
            previous?.pages,
          );
        }),
      [store, orgId, projectId, count],
    ),
  );
  const held = useRef<Array<() => void>>([]);
  useEffect(() => {
    const next =
      mine && host !== null && orgId !== null
        ? cursors.map((before) => host.demand({ orgId, projectId, before }))
        : [];
    held.current.forEach((release) => release());
    held.current = next;
  }, [mine, host, orgId, projectId, cursors]);
  useEffect(
    () => () => {
      held.current.forEach((release) => release());
      held.current = [];
    },
    [],
  );
  return {
    pages,
    again: (before: string | null = null) => {
      if (mine && orgId !== null) host?.again({ orgId, projectId, before });
    },
  };
}
