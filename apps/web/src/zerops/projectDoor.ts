/**
 * What a surface reads from the project's door before the account is read: each view unread.
 */
import {
  projectList,
  projectOffers,
  projectRelease,
  mergedGate,
} from "@t3tools/client-runtime/data";
import {
  projectProduction,
  type ProjectRepositories,
  type RepositoryLinesRead,
} from "@t3tools/client-runtime/data/projections/project";
import type { AppProduction } from "@t3tools/client-runtime/zerops/phaseWords";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useProjection } from "./accountData";
import {
  UNREAD_PROJECT_LIST,
  UNREAD_PROJECT_OFFERS,
  UNREAD_PROJECT_RELEASE,
  UNREAD_MERGED_GATE,
} from "~/zerops/projectFallback";

export const UNREAD_REPOSITORIES = Atom.make<ProjectRepositories>({
  all: undefined,
  shown: undefined,
  onGithub: undefined,
});

export const UNREAD_REPOSITORY_LINES = Atom.make<RepositoryLinesRead>({
  read: "reading",
  lines: [],
  together: undefined,
});

/** The project's name as HQ holds it (`projectList`); `undefined` until HQ said it. */
export function useProjectName(groupId: string | null | undefined): string | undefined {
  const { names } = useProjection(projectList, useAccountOrgId(), UNREAD_PROJECT_LIST);
  return groupId == null ? undefined : names[groupId];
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

const UNTOLD_PRODUCTION = Atom.make<AppProduction | undefined>(undefined);

/** Whether the application has a Production, and where (`projectProduction`); `undefined` until read. */
export function useAppProduction(appId: string | null): AppProduction | undefined {
  const orgId = useAccountOrgId();
  return useProjection(
    projectProduction,
    orgId === null || appId === null ? null : { orgId, appId },
    UNTOLD_PRODUCTION,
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
