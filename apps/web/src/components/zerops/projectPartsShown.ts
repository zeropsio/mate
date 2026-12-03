import { useSyncExternalStore } from "react";

import type { ProjectSitesInput } from "~/components/zerops/SidebarProjectSites";

/** One project’s places as the menu drew them. */
interface ProjectParts {
  readonly sites: ProjectSitesInput | undefined;
}

/** Sites by application, for the doors on its places. */
let byGroup: ReadonlyMap<string, ProjectSitesInput> = new Map();
const listeners = new Set<() => void>();

export function showProjectParts(drawn: Iterable<ProjectParts>): void {
  const groups = new Map<string, ProjectSitesInput>();
  for (const parts of drawn) {
    if (parts.sites !== undefined) groups.set(parts.sites.groupId, parts.sites);
  }
  if (
    groups.size === byGroup.size &&
    [...groups].every(([id, sites]) => byGroup.get(id) === sites)
  ) {
    return;
  }
  byGroup = groups;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** An application's places as the menu drew them; `undefined` while its row is not drawn. */
export function useProjectSitesOfGroup(groupId: string | undefined): ProjectSitesInput | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (groupId === undefined ? undefined : byGroup.get(groupId)),
    () => undefined,
  );
}
