import type { CanonicalProjectFlow, SettingsAccessRead } from "@t3tools/client-runtime/data";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";

import type { RepoState } from "~/components/zerops/gitMirror.logic";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";

import type { RepositoryQuery } from "../settingsNext.logic";

type CodeRepositories =
  | { readonly kind: "reading" }
  | { readonly kind: "unavailable" }
  | { readonly kind: "rows"; readonly entries: NonNullable<CanonicalProjectFlow["codeRepos"]> };

export function codeRepositories(
  groupRead: ApplicationPlaces["groupRead"],
  repos: CanonicalProjectFlow["codeRepos"],
  detailFailed = false,
): CodeRepositories {
  if (repos !== undefined)
    return { kind: "rows", entries: repos.filter(({ name }) => name !== RECIPE_REPO) };
  if (groupRead === "unavailable" || detailFailed) return { kind: "unavailable" };
  return { kind: "reading" };
}

type StageReads = SettingsAccessRead["stages"];
type KnownStage = Extract<StageReads[string], { readonly state: "known" }>;
type UnlistedReason = Exclude<KnownStage["repositories"][number]["access"], "listed" | "public">;

type ReaderAnswer =
  | { readonly kind: "listed"; readonly readers: ReadonlyArray<string> }
  | { readonly kind: "public" }
  | { readonly kind: "unlisted"; readonly reason: UnlistedReason };

export function codeReaders(stages: StageReads): ReadonlyMap<string, ReaderAnswer> {
  const answers = new Map<string, ReaderAnswer>();
  for (const stage of Object.values(stages)) {
    if (stage?.state !== "known") continue;
    for (const { repo, access, readers } of stage.repositories) {
      // Stages sharing a repository read the same remote. Keep an answer through a failed read.
      if (access === "unavailable" && answers.has(repo)) continue;
      const answer: ReaderAnswer =
        access === "listed"
          ? { kind: "listed", readers }
          : access === "public"
            ? { kind: "public" }
            : { kind: "unlisted", reason: access };
      answers.set(repo, answer);
    }
  }
  return answers;
}

const readerReasons = {
  internal: "Internal to the Git host's organization",
  unsupported: "This Git host doesn’t provide a reader list to HQ",
  unavailable: "HQ couldn’t read this repository’s access",
  too_many: "The repository has too many readers for HQ to list here",
} as const satisfies Record<UnlistedReason, string>;

export function codeReaderLine(answer: ReaderAnswer | undefined): string | undefined {
  switch (answer?.kind) {
    case "listed":
      return answer.readers.length === 0
        ? "No readers listed"
        : `Read by: ${answer.readers.join(", ")}`;
    case "public":
      return "Anyone can read it";
    case "unlisted":
      return readerReasons[answer.reason];
    case undefined:
      return undefined;
  }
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

type CodePress = { readonly kind: "connect" } | { readonly kind: "reconnect" };

/**
 * The Code tab's one press for the repository's state and the remote write offer. Opening it on
 * GitHub stands in its page's head, where every row leads.
 */
export function codePress(state: RepoState, canConnect: boolean): CodePress | null {
  if (!canConnect) return null;
  if (state.fix === "connect") return { kind: "connect" };
  if (!state.destination?.href?.startsWith("https://github.com/")) return null;
  return state.fix === "reconnect" ||
    state.fix === "set-up-github" ||
    (state.fix === "replace-token" && state.tone === "bad")
    ? { kind: "reconnect" }
    : null;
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
