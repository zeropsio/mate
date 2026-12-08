/**
 * What a surface reads from the project's door before the account is read: each view unread.
 */
import type { ProjectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";

export const UNREAD_REPOSITORIES = Atom.make<ProjectRepositories>({
  all: undefined,
  shown: undefined,
  onGithub: undefined,
});
