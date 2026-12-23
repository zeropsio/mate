/** A creation dialog open asks HQ who would reach the project it makes. */
import { newProjectAccess, type NewProjectAccessRead } from "@t3tools/client-runtime/data";
import type { RoleProjectKind } from "@t3tools/shared/zeropsRoles";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useLayoutEffect, useMemo } from "react";

import { useSettingsReadHost } from "./accountSettingsReads";
import { useHqDetailTarget } from "./useHqDetailTarget";

/** What a project about to be made is to its app: HQ names no other kind. */
export type NewProjectKind = Exclude<RoleProjectKind, "devstage">;

const READING = Atom.make<NewProjectAccessRead>({ kind: "reading" });
/** A brand new app has nobody of its own: the organization's roles say who reaches it. */
const NOBODY = Atom.make<NewProjectAccessRead>({ kind: "ready", access: [] });

export function useNewProjectAccess(
  appId: string | null,
  kind: NewProjectKind,
): NewProjectAccessRead {
  const { store, key: target } = useHqDetailTarget("app", appId);
  const key = useMemo(
    () => (target === null ? null : { orgId: target.orgId, appId: target.id, kind }),
    [kind, target],
  );
  const host = useSettingsReadHost("newProjectAccess");
  useLayoutEffect(() => {
    if (host !== null && key !== null) return host.demand(key);
  }, [host, key]);
  return useAtomValue(
    appId === null
      ? NOBODY
      : store === null || key === null
        ? READING
        : store.data.project(newProjectAccess, key),
  );
}
