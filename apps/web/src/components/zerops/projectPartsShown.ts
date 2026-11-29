import { useSyncExternalStore } from "react";

import type { ProjectReviewTags } from "~/components/zerops/SidebarProjectReview";
import type { ProjectSitesInput } from "~/components/zerops/SidebarProjectSites";

/** What a project's row hands its Review tag (`ProjectReviewTags`). */
type ProjectReviewInput = Parameters<typeof ProjectReviewTags>[0];

/** One project as the menu drew it: its places, what waits on a review, and its Mates. */
interface ProjectParts {
  readonly mateIds: ReadonlyArray<string>;
  readonly sites: ProjectSitesInput | undefined;
  readonly review: ProjectReviewInput | undefined;
}

/** Each Mate's project was drawn, with its Review input where there is one. */
let byMate: ReadonlyMap<string, ProjectReviewInput | undefined> = new Map();
/** Sites by application, for its headers and the doors on its places. */
let byGroup: ReadonlyMap<string, ProjectSitesInput> = new Map();
const listeners = new Set<() => void>();

export function showProjectParts(drawn: Iterable<ProjectParts>): void {
  const next = new Map<string, ProjectReviewInput | undefined>();
  const groups = new Map<string, ProjectSitesInput>();
  for (const parts of drawn) {
    for (const mateId of parts.mateIds) next.set(mateId, parts.review);
    if (parts.sites !== undefined) groups.set(parts.sites.groupId, parts.sites);
  }
  if (
    next.size === byMate.size &&
    [...next].every(([id, review]) => byMate.has(id) && byMate.get(id) === review) &&
    groups.size === byGroup.size &&
    [...groups].every(([id, sites]) => byGroup.get(id) === sites)
  ) {
    return;
  }
  byMate = next;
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

/**
 * Whether the menu has drawn this Mate's project: until then what the conversation's header gains
 * from it (its Review, its Sites) may still come. A Mate with no project waits for nothing.
 */
export function useProjectPartsDrawn(mateProjectId: string | undefined): boolean {
  return useSyncExternalStore(
    subscribe,
    () => mateProjectId === undefined || byMate.has(mateProjectId),
    () => true,
  );
}

export function useProjectReviewOf(
  mateProjectId: string | undefined,
): ProjectReviewInput | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (mateProjectId === undefined ? undefined : byMate.get(mateProjectId)),
    () => undefined,
  );
}
