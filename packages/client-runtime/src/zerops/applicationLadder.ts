import type { HqChange, HqChangePress, RepoListEntry } from "@t3tools/shared/hqChanges";
import type { HqOutsideEnvironment } from "@t3tools/shared/hqEnvironment";
import type { HqDraftModeValue } from "@t3tools/shared/hqModes";
import type { GroupEnvironment } from "./groupEnvironments.ts";
import type { UnreadEnvironment } from "./hq/environments.ts";
import { PHASE_WORDS } from "./phaseWords.ts";

type LadderEnvironment = Pick<GroupEnvironment, "tier" | "sources">;

export interface ApplicationLadder<Environment extends LadderEnvironment = LadderEnvironment> {
  /** The Stage environments a merge feeds, in HQ's declared order. */
  readonly mainStages: ReadonlyArray<Environment>;
  /** Whether HQ holds any Stage, even one following another source. */
  readonly stageHeld: boolean | undefined;
  readonly production: "mate" | "outside" | "none" | undefined;
  /** Repositories connected through the GitHub app, once HQ has listed them. */
  readonly githubRepos: ReadonlyArray<string> | undefined;
}

/**
 * Whether an application's work goes on from Merged to Live: not where its production is deployed
 * outside Mate or there is none. Until HQ has said, it does.
 */
export function workGoesLive(ladder: Pick<ApplicationLadder, "production"> | undefined): boolean {
  return ladder?.production !== "outside" && ladder?.production !== "none";
}

/** Project HQ's environment and repository facts without reading deploy progress. */
export function applicationLadder<Environment extends LadderEnvironment>({
  environments,
  outside,
  unread = [],
  repos,
}: {
  readonly environments: ReadonlyArray<Environment> | undefined;
  readonly outside?: HqOutsideEnvironment | undefined;
  readonly unread?: ReadonlyArray<UnreadEnvironment> | undefined;
  readonly repos?: ReadonlyArray<Pick<RepoListEntry, "name" | "remote">> | undefined;
}): ApplicationLadder<Environment> {
  const stages = environments?.filter(({ tier }) => tier === "stage");
  return {
    mainStages:
      stages?.filter(({ sources }) => sources !== "release" && sources.includes("main")) ?? [],
    stageHeld:
      stages === undefined
        ? undefined
        : stages.length > 0 || unread.some(({ tier }) => tier !== "production"),
    production:
      outside !== undefined
        ? "outside"
        : environments?.some(({ tier }) => tier === "production")
          ? "mate"
          : environments === undefined || unread.some(({ tier }) => tier !== "stage")
            ? undefined
            : "none",
    githubRepos: repos?.flatMap(({ name, remote }) => (remote?.via === "app" ? [name] : [])),
  };
}

type DescribedPress =
  | HqChangePress
  | HqDraftModeValue
  | "accept-only"
  | "merge-after-preview"
  | "release";

export type PressContext = Partial<Pick<ApplicationLadder, "githubRepos">> & {
  /** The Stage environments a merge feeds: Merge's words say Stage follows where there is one. */
  readonly mainStages?: ReadonlyArray<unknown> | undefined;
  readonly mateName?: string | undefined;
  readonly mergerName?: string | undefined;
  readonly repo?: string | undefined;
  readonly mergeRoute?: HqChange["mergeRoute"];
  readonly tag?: string | undefined;
  readonly creates?: ReadonlyArray<string> | undefined;
  readonly services?: ReadonlyArray<string> | undefined;
  /** How many merged changes a release puts live (HQ's application work `release.carries`). */
  readonly carries?: number | undefined;
  readonly gitRelease?:
    | { readonly branch: string; readonly destinations: ReadonlyArray<string> }
    | undefined;
};

interface PressWords {
  readonly label: string;
  readonly sentence?: string | undefined;
}

export interface AskToMergeWords extends PressWords {
  readonly label: `Ask ${string} to merge`;
  readonly sentence: string;
}

const STAGE_AFTER_MERGE = "Stage then builds it by itself";
export const PREVIEW_BUILD_MAY_FINISH = "A build already started may still finish.";

const askToMergeLabel = <Name extends string>(name: Name) => `Ask ${name} to merge` as const;
export const ASK_TO_MERGE = askToMergeLabel("a merger");
const andList = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** A change's recorded route takes precedence over its repository's current connection. */
export function changeUsesGithub({
  githubRepos,
  repo,
  mergeRoute,
}: Pick<PressContext, "githubRepos" | "repo" | "mergeRoute">): boolean {
  return mergeRoute === undefined
    ? repo !== undefined && githubRepos?.includes(repo) === true
    : mergeRoute.via === "github";
}

/** What a press starts. Its availability still comes from HQ's standing. */
export function changePressWords(press: "ask", context?: PressContext): AskToMergeWords;
export function changePressWords(press: DescribedPress, context?: PressContext): PressWords;
export function changePressWords(
  press: DescribedPress,
  {
    mainStages = [],
    githubRepos,
    mateName = "Mate",
    mergerName,
    repo,
    mergeRoute,
    tag,
    creates = [],
    services,
    carries,
    gitRelease,
  }: PressContext = {},
): PressWords {
  const mergeEnd = mainStages.length === 0 ? "." : `; ${STAGE_AFTER_MERGE}.`;
  switch (press) {
    case "review":
      return { label: "Review" };
    case "accept": {
      const github = changeUsesGithub({ githubRepos, repo, mergeRoute });
      return {
        label: "Accept",
        sentence: `Checks this version. If it passes, it becomes a change${github ? " and a PR on GitHub" : ""}.`,
      };
    }
    case "accept-only":
      return {
        label: "Accept only",
        sentence: `Checks it; it waits under ${PHASE_WORDS.preview} to be merged.`,
      };
    case "accept-merge":
      return {
        label: "Accept and merge",
        sentence: `Checks it, then adds it to main by itself${mergeEnd}`,
      };
    case "merge":
      return { label: "Merge", sentence: `Adds this change to main${mergeEnd}` };
    case "merge-after-preview":
      return { label: "Then it merges", sentence: `Then it merges${mergeEnd}` };
    case "rebuild":
      return {
        label: "Try on today's main",
        sentence: "Checks this version again on today's main; Merge waits until it passes.",
      };
    case "stop":
      return {
        label: "Stop",
        sentence: `Stops the check. ${PREVIEW_BUILD_MAY_FINISH}`,
      };
    case "ask":
      return {
        label: mergerName === undefined ? ASK_TO_MERGE : askToMergeLabel(mergerName),
        sentence: `${mergerName ?? "A merger"} sees it waiting under ${PHASE_WORDS.preview}.`,
      };
    case "ask-mate":
      return {
        label: `Ask ${mateName} to merge main into it`,
        sentence: `${mateName} brings in main and gives you a new version to accept.`,
      };
    case "take-back":
      return { label: "Take your ask back" };
    case "drop":
      return { label: "Drop it", sentence: "Closes it. Its code is kept." };
    case "not-now":
      return { label: "Not now" };
    case "try-again":
      return { label: "Let it try again" };
    case "release": {
      if (tag === undefined) return { label: "Release" };
      const what = creates.length === 1 ? creates[0] : `${String(creates.length)} services`;
      const label =
        creates.length === 0
          ? `Release ${tag}`
          : `Create ${what} and release ${tag.replace(/^Release /u, "")}`;
      if (gitRelease !== undefined) {
        const { branch, destinations } = gitRelease;
        const next = destinations.length === 1 ? "that repository" : "those repositories";
        return {
          label,
          sentence: `Mate pushes ${andList.format(destinations)}. What happens next is up to ${next}. Only Mate may write to ${branch}; a commit made there any other way stops Mate's pushes until you settle it.`,
        };
      }
      return {
        label,
        sentence:
          services !== undefined
            ? `Tags main as ${tag}. Production redeploys ${andList.format(services)} from it.`
            : carries === undefined
              ? undefined
              : `Puts ${tag} on production: ${String(carries)} merged ${carries === 1 ? "change" : "changes"}.`,
      };
    }
    case "step-by-step":
      return {
        label: "Step by step",
        sentence: "You accept each draft. You or a colleague can then merge the change.",
      };
    case "accept-and-merge":
      return {
        label: "Accept and merge",
        sentence: `You accept each draft. Mate merges the change when it is ready${mergeEnd}`,
      };
    case "changes-by-themselves":
      return {
        label: "Changes by themselves",
        sentence: "Finished drafts go on the Preview and become changes. You merge them yourself.",
      };
    case "straight-to-main":
      return {
        label: "Straight to main",
        sentence: `Finished drafts go on the Preview and merge by themselves when ready${mergeEnd}`,
      };
  }
}
