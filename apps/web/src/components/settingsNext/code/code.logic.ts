import type { ProjectRepositories } from "@t3tools/client-runtime/data/projections/project";
import type { SettingsAccessRead } from "@t3tools/client-runtime/data";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";

import type { DotTone } from "~/components/ui/dot";
import type { RepoState } from "@t3tools/client-runtime/zerops/repoState";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";

type CodeRepositories =
  | { readonly kind: "reading" }
  | { readonly kind: "unavailable" }
  | { readonly kind: "rows"; readonly entries: NonNullable<ProjectRepositories["shown"]> };

export function codeRepositories(
  groupRead: ApplicationPlaces["groupRead"],
  repos: ProjectRepositories["shown"],
): CodeRepositories {
  if (groupRead === "unavailable") return { kind: "unavailable" };
  if (repos === undefined) return { kind: "reading" };
  return { kind: "rows", entries: repos.filter(({ name }) => name !== RECIPE_REPO) };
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

const dotTone = {
  quiet: "neutral",
  busy: "info",
  ok: "success",
  warn: "warning",
  bad: "danger",
} as const satisfies Record<RepoState["tone"], DotTone>;

export function codeRepoLine(state: RepoState) {
  return {
    tone: dotTone[state.tone],
    destination: state.destination?.label,
    text:
      state.tone === "quiet" && state.destination === null
        ? "Kept in Mate · not on GitHub"
        : state.line,
  };
}

type CodePress =
  | { readonly kind: "connect" | "reconnect" }
  | { readonly kind: "open"; readonly href: string };

/** The Code tab has one action for the repository's existing state and remote write offer. */
export function codePress(state: RepoState, canConnect: boolean): CodePress | null {
  if (canConnect && state.fix === "connect") return { kind: "connect" };

  const href = state.destination?.href;
  if (!href?.startsWith("https://github.com/")) return null;

  if (
    canConnect &&
    (state.fix === "reconnect" ||
      state.fix === "set-up-github" ||
      (state.fix === "replace-token" && state.tone === "bad"))
  ) {
    return { kind: "reconnect" };
  }
  return { kind: "open", href };
}
