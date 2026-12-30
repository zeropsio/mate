/**
 * A Mate's main preview: its own running copy of everything merged into main, which it builds each
 * change on top of. HQ calls it the Mate's stage; the platform runs it as the Mate's stage services
 * (`appstage`). It is never the next release: a release is previewed on the application's Stage
 * alone. Its card's pop and its page say how it stands from one verdict (`mainPreviewStanding`),
 * which reads whether it stands broken (`mainPreviewFailure`, zcp `docs/spec-mate.md` §2.8e, *The
 * runs value*: a `main` run is `failed` while its newest deploy failed). A merged change's card
 * says only whether main runs that change yet (`mergedCardLinks`).
 */
import type { MateServiceAsks } from "./mateServiceAsks.ts";
import { countWords } from "@t3tools/shared/listWords";
import {
  mainMergesOf,
  runsMainSince,
  type HqRun,
  type MergedChange,
} from "@t3tools/shared/hqChanges";
import type { RecipeTierRead } from "@t3tools/shared/hqRecipe";

import { mateMainSites, type ChangeSites, type StageHold } from "./changeSites.ts";
import { LINK_WORDS, PLACE_WORDS } from "./phaseWords.ts";
import { partName, recipeTierServices } from "./recipeTier.ts";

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
 * (`building`), each said on its tile; one nobody can tell runs (`unknown`); else it runs main
 * (`current`).
 */
export type MainPreviewStanding =
  | "reading"
  | "none"
  | "stopped"
  | MateServiceAsks["standing"]
  | "behind"
  | "failed"
  | "building"
  | "unknown"
  | "current";

/** What the verdict reads, each from its one owner. */
export interface MainPreviewFacts {
  readonly services?: MateServiceAsks["standing"] | undefined;
  readonly reading: boolean;
  /** Its runs report names a main run. */
  readonly runs: boolean;
  /** HQ holds one of its repositories behind main's head (`stageBehindRepos`). */
  readonly behind: boolean;
  readonly failure: MainPreviewFailure | undefined;
  /** One of its parts builds main now (`mainPreviewBuilds`). */
  readonly builds: boolean;
  /** Every one of its parts is known to run or to sleep; false where one is not known. */
  readonly told: boolean;
  /** Zerops lists its Mate stopped (`matesStopped`): what its runs report says no longer runs. */
  readonly stopped: boolean;
}

/**
 * The one verdict of how a Mate's main preview stands. A stopped Mate's runs nothing, whatever its
 * last report said, until it starts. Behind main leads a failure and a build: an Update is what
 * moves a held copy on, whatever its parts do on the main it holds.
 */
export function mainPreviewStanding(facts: MainPreviewFacts): MainPreviewStanding {
  if (facts.reading) return "reading";
  if (!facts.runs && !facts.services) return "none";
  if (facts.stopped) return "stopped";
  if (facts.services === "needs") return "needs";
  if (facts.services === "creating") return facts.builds ? "building" : "creating";
  if (facts.behind) return "behind";
  if (facts.failure !== undefined) return "failed";
  if (facts.builds) return "building";
  if (!facts.told) return "unknown";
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

/**
 * A Mate's main preview in words, wherever it stands: its card's pop, its page, the Mate's menu,
 * its changes. People read it as **Merged app** (design-system.md §2): the merged code, running.
 */
export const MAIN_PREVIEW_WORDS = {
  /** The pop's title, where the Mate is not named around it. */
  title: (mate: string) => `${mate}'s merged app`,
  /** Its name where the Mate is named around it: its own page, the Mate's menu. */
  section: PLACE_WORDS.main,
  /** Its door on the Mate's card, beside Vault: what the press does, since it opens addresses. */
  door: "Open app",
  /**
   * What it runs and where, the same whatever its standing: how it stands is its badge's alone, so
   * a copy held behind main never claims every merged change beside it (#1214).
   */
  is: (mate: string) => `Your app's merged code, in ${mate}'s workspace.`,
  current: "Up to date",
  behind: "Out of date",
  /** A part of it is not known to run: never told as up to date. */
  unknown: "Can't tell if it runs",
  /** Out of date, with the merged changes it lacks (`mainPreviewBehindBy`). */
  behindBy: (count: number) => `${countWords(count, "change")} behind`,
  update: "Update",
  updating: "Updating",
  /** Nothing merged yet, so nothing of it runs. */
  none: LINK_WORDS.nothing,
  /**
   * Nothing runs, though main holds code, and main's setup names no part to run
   * (`mainPreviewUnrun`): a Draft adds one, and its merge starts it.
   */
  noPart:
    "Main has code, with nothing set up to run it yet: the Draft that adds the setup starts it once it merges.",
  /** Nothing runs, though main holds code and no setup is known to lack: only what is known. */
  notYet: (mate: string) => `Main has code, and ${mate} doesn't run it yet.`,
  /** It runs main, but no part of it has a public address to open (`MainPreviewReport.runs`). */
  noAddress: "It runs, with no address to open.",
} as const;

/**
 * Whether the project's code on main is more than its birth: a repository kept on GitHub or
 * following one holds code there (pushes arrive), or a change merged into one. A main preview with
 * nothing running then lacks a part, never merged code.
 */
export function mainPreviewCodeWithoutPart(
  repos:
    | ReadonlyArray<{
        readonly name: string;
        readonly role?: string | undefined;
        readonly mirror?: object | null | undefined;
        readonly follows?: string | undefined;
        readonly mainHead?: string | null | undefined;
      }>
    | undefined,
  changes: ReadonlyArray<MergedChange> | undefined,
): boolean {
  return (repos ?? []).some(
    ({ name, role, mirror, follows, mainHead }) =>
      role === "project" &&
      mainHead != null &&
      (mirror != null || follows !== undefined || mainMergesOf(changes, name).length > 0),
  );
}

/**
 * Why a main preview with nothing running has main's code beside it: the Mate tier on `main` is
 * known to name no part to run (`noPart`), or it names one, or is not read (`notYet`).
 * `undefined` while main holds no code: nothing is merged yet.
 */
export function mainPreviewUnrun(
  repos: Parameters<typeof mainPreviewCodeWithoutPart>[0],
  changes: Parameters<typeof mainPreviewCodeWithoutPart>[1],
  tier: RecipeTierRead | undefined,
): "noPart" | "notYet" | undefined {
  if (!mainPreviewCodeWithoutPart(repos, changes)) return undefined;
  if (tier === undefined) return "notYet";
  const runtimes =
    tier.state === "present"
      ? (recipeTierServices(tier.importYaml) ?? []).filter(
          ({ role }) => role === "dev" || role === "stage",
        )
      : [];
  return runtimes.length === 0 ? "noPart" : "notYet";
}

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
  services?: MateServiceAsks["standing"],
): MergedMainStanding | undefined {
  const mains = (runs ?? []).filter((run) => run.slot === "main" && merges.has(run.repo));
  if (mains.length === 0) return services === "needs" ? "held" : undefined;
  const since = (run: HqRun) =>
    runsMainSince(run, merges.get(run.repo), mainLines.get(run.repo) ?? []);
  const includes = (run: HqRun) =>
    (run.state === "running" || run.state === "asleep") && since(run) === true;
  if (mains.every(includes)) return "includes";
  if (services === "needs") return "held";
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
  services?: MateServiceAsks["standing"],
): MainPreviewReport {
  return {
    sites: mateMainSites(runs, mainHeads, place, called, stage, services),
    failure: mainPreviewFailure(runs),
    runs: runs?.some(({ slot }) => slot === "main") === true,
  };
}
