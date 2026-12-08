/**
 * Who reads a repository a Git Stage delivers to, in one wording, from HQ's access answer. Code's
 * rows and a Git Stage's row in Places say it alike.
 *
 * @module data/projections/place/placeReaders
 */
import type { SettingsAccessRead } from "../settingsAccess.ts";

type StageRead = SettingsAccessRead["stages"][string];
type Repository = Extract<StageRead, { readonly state: "known" }>["repositories"][number];

const UNLISTED = {
  internal: "Internal to the Git host's organization",
  unsupported: "This Git host doesn’t provide a reader list to HQ",
  unavailable: "HQ couldn’t read this repository’s access",
  too_many: "The repository has too many readers for HQ to list here",
} as const satisfies Record<Exclude<Repository["access"], "listed" | "public">, string>;

function readersLine({ access, readers }: Repository): string {
  switch (access) {
    case "listed":
      return readers.length === 0 ? "No readers listed" : `Read by: ${readers.join(", ")}`;
    case "public":
      return "Anyone can read it";
    default:
      return UNLISTED[access];
  }
}

/** One Stage's readers: why HQ could not read them, else each repository's line. */
export interface StageReadersOf {
  readonly failed: string | undefined;
  readonly repositories: Readonly<Record<string, string>>;
}

/**
 * Every Git Stage's readers and every repository's line across them. Stages sharing a repository
 * read the same remote, so one Stage's failed read keeps another's answer for it.
 */
export function placeReadersOf(stages: SettingsAccessRead["stages"]): {
  readonly stages: Readonly<Record<string, StageReadersOf | undefined>>;
  readonly repositories: Readonly<Record<string, string>>;
} {
  const repositories: Record<string, string> = {};
  const byStage: Record<string, StageReadersOf | undefined> = {};
  for (const [stageId, stage] of Object.entries(stages)) {
    if (stage?.state === "failed") {
      byStage[stageId] = { failed: stage.words, repositories: {} };
      continue;
    }
    if (stage?.state !== "known") continue;
    const own: Record<string, string> = {};
    for (const repository of stage.repositories) {
      own[repository.repo] = readersLine(repository);
      if (repository.access === "unavailable" && repositories[repository.repo] !== undefined)
        continue;
      repositories[repository.repo] = own[repository.repo]!;
    }
    byStage[stageId] = { failed: undefined, repositories: own };
  }
  return { stages: byStage, repositories };
}
