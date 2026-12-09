import type {
  ProjectRepositories,
  RepositoryLine,
} from "@t3tools/client-runtime/data/projections/project";
import type { repositoryStorage } from "@t3tools/client-runtime/zerops/gitBrowse/home";

import type { StatusTone } from "~/components/ui/status-mark";
import { STORAGE_TONE } from "~/components/zerops/gitBrowser/GitRepositoryStorage";

import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";

import type { RepositoryQuery } from "../settingsNext.logic";

type CodeRepositories<Repo> =
  | { readonly kind: "reading" }
  | { readonly kind: "unavailable" }
  | { readonly kind: "rows"; readonly entries: ReadonlyArray<Repo> };

/** The Code list's state over the door's shown repositories. */
export function codeRepositories<Repo = NonNullable<ProjectRepositories["shown"]>[number]>(
  groupRead: ApplicationPlaces["groupRead"],
  repos: ReadonlyArray<Repo> | undefined,
  detailFailed = false,
): CodeRepositories<Repo> {
  if (repos !== undefined) return { kind: "rows", entries: repos };
  if (groupRead === "unavailable" || detailFailed) return { kind: "unavailable" };
  return { kind: "reading" };
}

/**
 * Where a Code row leads in our Git and what its line says of the Mates' work there: Changes,
 * counted and standing, while any are open; else the repository's own page.
 */
export function codeRowOpens(
  status: { readonly open: number; readonly words: string } | undefined,
): { readonly query: RepositoryQuery; readonly changes: string | undefined } {
  if (status === undefined) return { query: {}, changes: undefined };
  const count = `${String(status.open)} open ${status.open === 1 ? "change" : "changes"}`;
  return {
    query: { view: "changes" },
    changes: status.words === "" ? count : `${count} · ${status.words}`,
  };
}

/**
 * A Code row's line: its storage leads from near its limit, then the Mates' open changes, then its
 * repository line (`repositoryLines`) unless the list's head says it for all, then who reads it on
 * a Git Stage; its mark is the line's, else its storage's.
 */
export function codeRowLine(input: {
  readonly line: RepositoryLine | undefined;
  /** The list's head says the line every repository shares. */
  readonly together: boolean;
  readonly storage: ReturnType<typeof repositoryStorage>;
  readonly changes: string | undefined;
  readonly readersLine: string | undefined;
}): { readonly tone: StatusTone | undefined; readonly text: string } {
  const { line, together, storage, changes, readersLine } = input;
  return {
    tone: line?.tone ?? (storage.fill === null ? undefined : STORAGE_TONE[storage.fill]),
    text: [storage.attention ?? undefined, changes, together ? undefined : line?.line, readersLine]
      .filter((part) => part !== undefined)
      .join(" · "),
  };
}
