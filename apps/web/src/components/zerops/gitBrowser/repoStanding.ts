import { createContext, use, type ReactNode } from "react";

/**
 * The repository's standing row, and whether it holds up the changes open on it: its frame gives it
 * to the Changes page, which draws it over them.
 */
export const RepoStandingContext = createContext<{
  readonly row: ReactNode;
  readonly holds: boolean;
} | null>(null);

export const useRepoStanding = () => use(RepoStandingContext);
