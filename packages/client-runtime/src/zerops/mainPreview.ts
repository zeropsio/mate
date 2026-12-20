/**
 * A Mate's main preview: its own running copy of everything merged into main, which it builds each
 * change on top of. HQ calls it the Mate's stage; the platform runs it as the Mate's stage services
 * (`appstage`). It is never the next release: a release is previewed on the application's Stage
 * alone. Its card's pop and its page say how it stands from one verdict (`mainPreviewStanding`),
 * and every open change of the Mate reads whether it stands broken (`mainPreviewFailure`, zcp
 * `docs/spec-mate.md` §2.8e, *The runs value*: a `main` run is `failed` while its newest deploy
 * failed), as each is checked and tried against it.
 */
import { countWords } from "@t3tools/shared/listWords";
import {
  mainMergesOf,
  runsMainSince,
  type HqRun,
  type MergedChange,
} from "@t3tools/shared/hqChanges";

import { mateMainSites, type ChangeSites, type StageHold } from "./changeSites.ts";
import { LINK_WORDS } from "./phaseWords.ts";
import { partName } from "./recipeTier.ts";

/** The parts whose main preview did not build, each by the name people read it by. */
export interface MainPreviewFailure {
  readonly parts: ReadonlyArray<string>;
}

/** Its runs report's failed main previews; none while every one built or none is reported. */
export function mainPreviewFailure(
  runs: ReadonlyArray<Pick<HqRun, "slot" | "part" | "state">> | undefined,
): MainPreviewFailure | undefined {
  const parts = new Set<string>();
  for (const run of runs ?? []) {
    if (run.slot === "main" && run.state === "failed") parts.add(partName(run.part));
  }
  return parts.size === 0 ? undefined : { parts: [...parts] };
}

/**
 * How a Mate's main preview stands: its runs report still on its way (`reading`); nothing merged,
 * so nothing of it runs (`none`); held on an older main than main's head (`behind`, HQ's stage
 * `behind`), which Update moves on; a part that did not build (`failed`) or one building main
 * (`building`), each said on its tile; else it runs main (`current`).
 */
export type MainPreviewStanding = "reading" | "none" | "behind" | "failed" | "building" | "current";

/** What the verdict reads, each from its one owner. */
export interface MainPreviewFacts {
  readonly reading: boolean;
  /** Its runs report names a main run. */
  readonly runs: boolean;
  /** HQ holds one of its repositories behind main's head (`stageBehindRepos`). */
  readonly behind: boolean;
  readonly failure: MainPreviewFailure | undefined;
  /** One of its parts builds main now (`mainPreviewBuilds`). */
  readonly builds: boolean;
}

/**
 * The one verdict of how a Mate's main preview stands. Behind main leads a failure and a build: an
 * Update is what moves a held copy on, whatever its parts do on the main it holds.
 */
export function mainPreviewStanding(facts: MainPreviewFacts): MainPreviewStanding {
  if (facts.reading) return "reading";
  if (!facts.runs) return "none";
  if (facts.behind) return "behind";
  if (facts.failure !== undefined) return "failed";
  if (facts.builds) return "building";
  return "current";
}

/**
 * How many merged changes a held main preview lacks (Behind main · N): in each repository HQ holds
 * behind, the changes merged after the one whose merge its main run serves (zcp names that commit,
 * `HqRun.commit`), in the order HQ recorded them (`mainMergesOf`). None where a behind repository
 * has no main run naming a commit, where that commit is no change's merge (main as born, a push of
 * its own), or where nothing is counted: Behind main then stands without a number rather than a
 * guessed one.
 */
export function mainPreviewBehindBy(
  behindRepos: ReadonlyArray<string>,
  runs: ReadonlyArray<Pick<HqRun, "slot" | "repo" | "commit">> | undefined,
  changes: ReadonlyArray<MergedChange> | undefined,
): number | undefined {
  if (behindRepos.length === 0 || changes === undefined) return undefined;
  const lacking = new Set<number>();
  for (const repo of behindRepos) {
    const commit = (runs ?? []).find((run) => run.slot === "main" && run.repo === repo)?.commit;
    if (commit === null || commit === undefined) return undefined;
    const merges = mainMergesOf(changes, repo);
    const served = merges.findIndex(({ sha }) => sha === commit);
    if (served === -1) return undefined;
    for (const { number } of merges.slice(served + 1)) lacking.add(number);
  }
  return lacking.size === 0 ? undefined : lacking.size;
}

/** A Mate's main preview in words, wherever it stands: its card's pop, its page, its changes. */
export const MAIN_PREVIEW_WORDS = {
  /** The pop's title. */
  title: (mate: string) => `${mate}'s main preview`,
  /** The section's title on the Mate's own page, where the page names the Mate. */
  section: "Main preview",
  /**
   * What it is, in one line, said where it appears, from the verdict its badge reads: a copy held
   * behind main never claims everything merged (#1214).
   */
  is: (mate: string, standing: MainPreviewStanding) =>
    standing === "behind"
      ? `${mate}'s copy of the app, held at an earlier main.`
      : `${mate}'s copy of the app, with everything merged so far.`,
  current: "Up to date",
  behind: "Behind main",
  /** Behind main with the merged changes it lacks (`mainPreviewBehindBy`). */
  behindBy: (count: number) => `Behind main · ${countWords(count, "change")} since`,
  update: "Update",
  updating: "Updating",
  /** Nothing merged yet, so nothing of it runs. */
  none: LINK_WORDS.nothing,
  /** It runs main, but no part of it has a public address to open (`MainPreviewReport.runs`). */
  noAddress: "It runs, with no address to open.",
  failed: ({ parts }: MainPreviewFailure) => `Main preview: ${LINK_WORDS.didntBuild(parts)}`,
  /** What "Ask <Mate> to fix it" leaves in its Mate's composer. */
  ask: (failure: MainPreviewFailure) =>
    `${MAIN_PREVIEW_WORDS.failed(failure)}. Find out why and fix it.`,
} as const;

/** A Mate's main preview as its runs report says: its tiles, what did not build, whether it runs. */
export interface MainPreviewReport {
  /** Its tiles (`mateMainSites`); none where no part has an address or is on its way to one. */
  readonly sites: ChangeSites | undefined;
  /** The parts whose main's preview did not build (`mainPreviewFailure`). */
  readonly failure: MainPreviewFailure | undefined;
  /**
   * Its runs report names a main's preview, with or without a public address (zcp reports a main
   * run without one when its service has none, as R3's and R9's did on 2026-12-12): merged work
   * runs there even where no tile opens it.
   */
  readonly runs: boolean;
}

/**
 * Where a merged change stands on its Mate's main preview, from the runs of the repositories it
 * merged into (state synthesis 12-19, T1, #1194): every one runs main at or after its merge
 * (`includes`, `runsMainSince`); one failed building its own merge (`failed`); one builds while the
 * version before serves (`updating`, by its run's own state alone); a held stage keeps the version
 * before (`held`); else one runs a commit `main` names before its merge with nothing building
 * (`behind`), never told as a build. None where no main preview runs its repositories, or where
 * nothing proves one behind (a commit `main` as known does not name).
 */
export type MergedMainStanding = "includes" | "failed" | "updating" | "held" | "behind";

export function mergedMainStanding(
  /** Each repository the change merged into, with its merge commit there. */
  merges: ReadonlyMap<string, string>,
  runs: ReadonlyArray<HqRun> | undefined,
  /** Each repository's `main` as known, oldest first and its head last (`mainLineOf`), by name. */
  mainLines: ReadonlyMap<string, ReadonlyArray<string>>,
  stage?: StageHold | undefined,
): MergedMainStanding | undefined {
  const mains = (runs ?? []).filter((run) => run.slot === "main" && merges.has(run.repo));
  if (mains.length === 0) return undefined;
  const since = (run: HqRun) =>
    runsMainSince(run, merges.get(run.repo), mainLines.get(run.repo) ?? []);
  const includes = (run: HqRun) =>
    (run.state === "running" || run.state === "asleep") && since(run) === true;
  if (mains.every(includes)) return "includes";
  if (mains.some((run) => run.state === "failed" && run.failedCommit === merges.get(run.repo)))
    return "failed";
  if (mains.some((run) => run.state === "building")) return "updating";
  const held = new Set(
    stage === undefined || stage.follows
      ? []
      : stage.repos.flatMap(({ repo, target, behind }) =>
          behind || target === null || target !== merges.get(repo) ? [repo] : [],
        ),
  );
  if (mains.some((run) => !includes(run) && held.has(run.repo))) return "held";
  return mains.some((run) => since(run) === false) ? "behind" : undefined;
}

/** What a merged change's card says of its Mate's main preview (`mergedMainStanding`). */
export const MERGED_MAIN_WORDS = {
  includes: (number: number | undefined) =>
    number === undefined
      ? "Main's preview includes it"
      : `Main's preview includes #${String(number)}`,
  failed: (number: number | undefined) =>
    `${number === undefined ? "It" : `#${String(number)}`} failed to build · previous version open`,
  updating: "Serving the previous version · Updating",
  /** Its stage waits for an Update: the card offers it beside these words where HQ does. */
  held: (number: number | undefined) =>
    number === undefined
      ? "Not on main's preview yet"
      : `Main's preview doesn't include #${String(number)} yet`,
  /**
   * Its main's preview runs an older main and builds nothing yet: the change's own fact, never
   * "Behind main", which is the preview's word and reads on a change's card as the change's.
   */
  behind: (number: number | undefined) =>
    number === undefined
      ? "Main's preview doesn't run it yet"
      : `Main's preview doesn't run #${String(number)} yet`,
} as const;

/** The words of a merged change's main preview standing. */
export function mergedMainWords(standing: MergedMainStanding, number: number | undefined): string {
  switch (standing) {
    case "includes":
      return MERGED_MAIN_WORDS.includes(number);
    case "failed":
      return MERGED_MAIN_WORDS.failed(number);
    case "held":
      return MERGED_MAIN_WORDS.held(number);
    case "behind":
      return MERGED_MAIN_WORDS.behind(number);
    default:
      return MERGED_MAIN_WORDS[standing];
  }
}

/** A Mate's main preview from its runs report, judged against main's heads. */
export function mainPreviewReport(
  runs: ReadonlyArray<HqRun> | undefined,
  /** Each repository's `main` head as HQ records it, by the repository's name. */
  mainHeads: ReadonlyMap<string, string>,
  place: { readonly groupId: string; readonly mateProjectId: string },
  /** The parts another part calls (`calledParts`): each tile stands after its callers. */
  called: ReadonlySet<string>,
  /** Its stage, where HQ names it (`mateMainSites`). */
  stage?: StageHold | undefined,
): MainPreviewReport {
  return {
    sites: mateMainSites(runs, mainHeads, place, called, stage),
    failure: mainPreviewFailure(runs),
    runs: runs?.some(({ slot }) => slot === "main") === true,
  };
}
