/**
 * What a surface reads from the project's door before the account is read: each view unread.
 */
import {
  projectList,
  projectOffers,
  projectRelease,
  mergedGate,
} from "@t3tools/client-runtime/data";
import type {
  ProjectRepositories,
  RepositoryLinesRead,
} from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";
import { useState } from "react";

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

/** The application's Merged gate: its one state on the way to Production (`mergedGate`). */
export function useMergedGate(appId: string) {
  const orgId = useAccountOrgId();
  return useProjection(
    mergedGate,
    orgId === null || appId === "" ? null : { orgId, appId },
    UNREAD_MERGED_GATE,
  );
}

/**
 * The Merged gate as its button and its card stand: HQ reads the next release anew after every merge,
 * and meanwhile what it last said stands, so neither goes and comes back.
 */
export function useStandingGate(appId: string) {
  const gate = useMergedGate(appId);
  const [last, setLast] = useState({ appId, gate });
  if (gate.g !== "reading" && (last.appId !== appId || last.gate !== gate))
    setLast({ appId, gate });
  const stands = gate.g === "reading" && last.appId === appId && last.gate.g !== "unread";
  return stands ? last.gate : gate;
}
