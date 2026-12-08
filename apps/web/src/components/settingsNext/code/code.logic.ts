import type { ProjectRepositories } from "@t3tools/client-runtime/data/projections/project";

import type { RepoState } from "~/components/zerops/gitMirror.logic";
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

export function codeRepoLine(state: RepoState) {
  const destination = state.destination?.label;
  return {
    tone: state.tone === "warn" ? "warning" : state.tone === "bad" ? "danger" : undefined,
    destination,
    text:
      state.tone === "ok"
        ? state.syncDetail
        : state.tone === "quiet" && destination === undefined
          ? "Kept in Mate"
          : state.line,
  } as const;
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
 * Overview's Code line over each repository's state: up to three repositories, those in trouble
 * first, each said in Code's own line, and the worst tone among them; `null` states: unavailable.
 */
export function overviewCodeLine(
  states: ReadonlyArray<{ readonly name: string; readonly state: RepoState }> | null,
): { readonly line: string; readonly trouble: "warn" | "bad" | undefined } {
  if (states === null) return { line: "Repositories are unavailable", trouble: undefined };
  const order = states
    .map(({ name, state }) => ({
      name,
      problem: state.tone === "warn" || state.tone === "bad",
      tone: state.tone,
      text: codeRepoLine(state).text,
    }))
    .sort((left, right) => Number(right.problem) - Number(left.problem));
  const names = order
    .slice(0, 3)
    .map(({ name, problem, text }) => (problem ? `${name}: ${text}` : name));
  const more = order.length - names.length;
  const first = order[0];
  return {
    line:
      names.length === 0
        ? "No repository yet"
        : `${names.join(" · ")}${more > 0 ? ` and ${more} more` : ""}`,
    trouble:
      first?.problem === true && (first.tone === "warn" || first.tone === "bad")
        ? first.tone
        : undefined,
  };
}
