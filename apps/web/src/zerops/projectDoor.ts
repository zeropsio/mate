/**
 * What a surface reads from the project's door before the account is read: each view unread.
 */
import {
  projectList,
  projectOffers,
  projectRelease,
  mergedGate,
  releaseSheet,
} from "@t3tools/client-runtime/data";
import type { ProjectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useProjection } from "./accountData";
import {
  UNREAD_PROJECT_LIST,
  UNREAD_PROJECT_OFFERS,
  UNREAD_PROJECT_RELEASE,
  UNREAD_MERGED_GATE,
  UNREAD_RELEASE_SHEET,
} from "~/zerops/projectFallback";

export const UNREAD_REPOSITORIES = Atom.make<ProjectRepositories>({
  all: undefined,
  shown: undefined,
  onGithub: undefined,
});

/** The project's name as HQ holds it (`projectList`); `undefined` until HQ said it. */
export function useProjectName(groupId: string | null | undefined): string | undefined {
  const { names } = useProjection(projectList, useAccountOrgId(), UNREAD_PROJECT_LIST);
  return groupId == null ? undefined : names[groupId];
}

/** Every project's name by its id, as HQ holds them (`projectList`). */
export function useProjectNamesById(): Readonly<Record<string, string>> {
  return useProjection(projectList, useAccountOrgId(), UNREAD_PROJECT_LIST).names;
}

/** What the reader may do on the application's page, as HQ offers it (`projectOffers`). */
export function useProjectOffers(appId: string) {
  const orgId = useAccountOrgId();
  return useProjection(
    projectOffers,
    orgId === null || appId === "" ? null : { orgId, appId },
    UNREAD_PROJECT_OFFERS,
  );
}

/** The application's next release as HQ offers it to the reader (`projectRelease`). */
export function useProjectRelease(appId: string) {
  const orgId = useAccountOrgId();
  return useProjection(
    projectRelease,
    orgId === null || appId === "" ? null : { orgId, appId },
    UNREAD_PROJECT_RELEASE,
  );
}

/** The application's Merged gate: its one state on the way to Production (`mergedGate`). */
export function useMergedGate(appId: string) {
  const orgId = useAccountOrgId();
  return useProjection(
    mergedGate,
    orgId === null || appId === "" ? null : { orgId, appId },
    UNREAD_MERGED_GATE,
  );
}

/** Every change a release of the application takes, and what part of main can go (`releaseSheet`). */
export function useReleaseSheet(appId: string) {
  const orgId = useAccountOrgId();
  return useProjection(
    releaseSheet,
    orgId === null || appId === "" ? null : { orgId, appId },
    UNREAD_RELEASE_SHEET,
  );
}
