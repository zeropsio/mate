/**
 * What a surface reads from the project's door before the account is read: each view unread.
 */
import { projectList } from "@t3tools/client-runtime/data";
import type { ProjectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useProjection } from "./accountData";

export const UNREAD_REPOSITORIES = Atom.make<ProjectRepositories>({
  all: undefined,
  shown: undefined,
  onGithub: undefined,
});

const UNREAD_PROJECTS = Atom.make(projectList.unread);

/** The project's name as HQ holds it (`projectList`); `undefined` until HQ said it. */
export function useProjectName(groupId: string | null | undefined): string | undefined {
  const { names } = useProjection(projectList, useAccountOrgId(), UNREAD_PROJECTS);
  return groupId == null ? undefined : names[groupId];
}

/** Every project's name by its id, as HQ holds them (`projectList`). */
export function useProjectNamesById(): Readonly<Record<string, string>> {
  return useProjection(projectList, useAccountOrgId(), UNREAD_PROJECTS).names;
}
