/**
 * A Stage's own facts in the words its row, its Add a Stage sheet and its settings say them: what it
 * builds from, when it builds, whether it runs its source's head, and what a form sends HQ. A Stage
 * is its own Zerops project; each one has its source (`main` or a branch people push to) and its
 * After merge rule, every push by default (Karel, 2026-12-19). A Mate's main preview is no Stage.
 *
 * Pure.
 */
import {
  mateDeletionWaitLine,
  type CanonicalProjectFlow,
  type HqOperationStanding,
  type MateDeletion,
} from "@t3tools/client-runtime/data";
import type { StageOfRow } from "@t3tools/client-runtime/zerops";
import { deployStand, halfMergedWords, type HqJob } from "@t3tools/client-runtime/zerops/hq";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { MOVED_AWAY_REMOVAL_BODY, MOVED_AWAY_REMOVAL_LINE } from "./productionRemoval.logic";
import type { HqFollowSetting, HqFollowValue } from "@t3tools/shared/hqFollow";
import {
  stageRuleSaid,
  stageSourceName,
  type HqStage,
  type HqStageSource,
} from "@t3tools/shared/hqStage";

/** A Stage as its row carries it: HQ's record and its environment's name, which writes take. */
/** A Stage's (or Production's) one word while HQ removes it, on its row, its page head and its Remove row. */
export const STAGE_BEING_REMOVED = "Being removed";

export type StageRecord = StageOfRow;

/** The branch a Stage builds from, by name. */
export const sourceNameOf = (source: HqStageSource): string => stageSourceName(source);

/** The rules a Stage offers: HQ's own two, its default first. A tag rule waits for HQ's offer. */
export type StageRule = "every-push" | "manual";
const STAGE_RULES: ReadonlyArray<StageRule> = ["every-push", "manual"];

const isStageRule = (value: HqFollowValue): value is StageRule =>
  (STAGE_RULES as ReadonlyArray<HqFollowValue>).includes(value);

/** A Stage row's facts. */
export interface StageRowFacts {
  /** The branch it builds from, by name. */
  readonly source: string;
  /** `every push`, `manually`: the row's short word for its rule. */
  readonly rule: string;
  /** Whether its source moved past what it runs in any repository. */
  readonly behind: boolean;
  /** Whether the reader may press *Update* on it now: HQ offers it while it is behind. */
  readonly update: boolean;
  /** The half merged change an Update would be refused on, and what lets it go in words. */
  readonly held?: { readonly change: number; readonly words: string };
  /** When what it runs was last chosen, of all its repositories (ISO 8601); none where HQ does not know. */
  readonly chosenAt?: string;
}

/** `every push`, `manually`; a value HQ adds later is said as HQ names it. */
export function stageRuleWord(value: HqFollowValue | string): string {
  return stageRuleSaid(value);
}

export function stageRowOf(stage: HqStage | undefined): StageRowFacts | undefined {
  if (stage === undefined) return undefined;
  const behind = stage.selection.some((entry) => entry.behind);
  const held =
    stage.held == null
      ? undefined
      : {
          change: stage.held.change,
          words: halfMergedWords(stage.held.change),
        };
  const chosenAt = stage.selection
    .flatMap((entry) => (entry.at === null ? [] : [entry.at]))
    .reduce<string | undefined>(
      (last, at) => (last === undefined || at > last ? at : last),
      undefined,
    );
  return {
    source: stageSourceName(stage.source),
    rule: stageRuleWord(stage.follow.afterMerge),
    behind,
    update: behind && held === undefined && stage.may.includes("update"),
    ...(held === undefined ? {} : { held }),
    ...(chosenAt === undefined ? {} : { chosenAt }),
  };
}

/**
 * The rules a Stage's form offers, in HQ's order: those HQ lists in `choices` that this build
 * knows. A rule HQ does not offer (a tag, until it does) is not drawn; none read, HQ's two.
 */
export function stageRuleChoices(
  setting: Pick<HqFollowSetting, "choices"> | undefined,
): ReadonlyArray<StageRule> {
  if (setting === undefined) return STAGE_RULES;
  return setting.choices.filter(isStageRule);
}

/** What a choice is called and what it says, where `source` is the branch it builds from. */
export function stageRuleChoiceWords(
  rule: StageRule,
  source: string,
  name: string,
): { readonly title: string; readonly line: string } {
  // `main` is the merged code, which a person never reads as a branch's name.
  const merged = source === "main";
  return rule === "every-push"
    ? merged
      ? { title: "Every merge", line: "Also a push on GitHub." }
      : { title: "Every push", line: `Right away, each time ${source} moves.` }
    : {
        title: "Only by hand",
        line: `It says Out of date till someone presses Update ${name}.`,
      };
}

/** What a write to a Stage asked for: the branch it builds from (`null` is main), or when it builds. */
export type StageAsked =
  | { readonly what: "source"; readonly branch: string | null }
  | { readonly what: "rule"; readonly value: HqFollowValue | null };

export interface StageWriteTrouble {
  readonly words: string;
  readonly asked: StageAsked;
}

/** A write's trouble in words, until the Stage shows what the write asked for. */
export function stageTroubleSaid(
  trouble: StageWriteTrouble | null,
  stage: Pick<HqStage, "source" | "follow">,
): string | null {
  if (trouble === null) return null;
  const { asked, words } = trouble;
  const shown =
    asked.what === "rule"
      ? stage.follow.afterMerge === asked.value
      : (stage.source.kind === "branch" ? stage.source.branch : null) === asked.branch;
  return shown ? null : words;
}

/**
 * Why Git would not take `branch` as a branch's name (`git check-ref-format --branch`'s rules a
 * person meets), or `undefined` for a name it takes. HQ checks it again (`bad_branch`).
 */
export function branchProblem(branch: string): string | undefined {
  const name = branch.trim();
  if (name.length === 0) return "Name the branch.";
  if (name === "main") return "That is the merged code: choose it above.";
  if (
    [...name].some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f) ||
    /[\s~^:?*[\\]/.test(name) ||
    name.includes("..") ||
    name.includes("@{") ||
    name.includes("//") ||
    name === "@" ||
    name.startsWith("-") ||
    name.startsWith("/") ||
    name.endsWith("/") ||
    name.endsWith(".") ||
    name.endsWith(".lock") ||
    name.split("/").some((part) => part.startsWith("."))
  )
    return "Git does not take this as a branch name.";
  return undefined;
}

/** A Stage form's choices as typed. */
export interface StageDraft {
  readonly name: string;
  readonly source: HqStageSource["kind"];
  readonly branch: string;
  readonly rule: StageRule;
  /** *Give it its own Mate*: someone builds directly in this Stage; HQ births it as a Mate. */
  readonly ownMate: boolean;
}

export const NEW_STAGE_DRAFT: StageDraft = {
  name: "",
  source: "main",
  branch: "",
  rule: "every-push",
  ownMate: false,
};

/** *Give it its own Mate*: the sheet's checkbox under *Who can open it*, off by default. */
export const STAGE_OWN_MATE_WORDS = {
  label: "Give it its own Mate",
  line: "Someone builds directly in this Stage.",
} as const;

/** The source a draft names. */
export function draftSource(draft: Pick<StageDraft, "source" | "branch">): HqStageSource {
  return draft.source === "main"
    ? { kind: "main" }
    : { kind: "branch", branch: draft.branch.trim() };
}

/**
 * The name HQ records for a Stage typed as `name`: lower case, words joined by `-`, starting with a
 * letter, at most 63 characters (HQ's `^[a-z][a-z0-9-]{0,62}$`); empty where nothing of it is left.
 */
export function stageSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[^a-z]+/, "")
    .slice(0, 63)
    .replace(/-+$/, "");
}

/**
 * Why a new Stage's form cannot be sent, or `undefined`: it needs a name no environment of the
 * application holds (`taken`, HQ's `environment_name_taken`) and a branch Git takes.
 */
export function stageDraftProblem(
  draft: StageDraft,
  taken: ReadonlyArray<string>,
): string | undefined {
  return (
    stageNameProblem(draft.name, taken) ??
    (draft.source === "branch" ? branchProblem(draft.branch) : undefined)
  );
}

/** Why a new Stage's name cannot be sent, or `undefined`: empty, no letter to start, or taken. */
export function stageNameProblem(typed: string, taken: ReadonlyArray<string>): string | undefined {
  const name = typed.trim();
  if (name.length === 0) return "Name the Stage.";
  const slug = stageSlug(name);
  if (slug.length === 0) return "Start the name with a letter.";
  if (stageNameTaken(name, taken)) return `This project already has ${name}.`;
  return undefined;
}

/**
 * What the sheet says of its draft, and whether the name is taken: a taken name as it is typed (lead
 * 12-20 16:20), the rest once Add was pressed. One already sent is judged no more: the names being
 * created are its own then, and it would be refused for itself while it is set up.
 */
export function stageDraftSaid(
  draft: StageDraft,
  taken: ReadonlyArray<string>,
  press: { readonly tried: boolean; readonly sent: boolean },
): { readonly problem: string | undefined; readonly nameTaken: boolean } {
  if (press.sent) return { problem: undefined, nameTaken: false };
  const nameTaken = stageNameTaken(draft.name, taken);
  return {
    problem: press.tried || nameTaken ? stageDraftProblem(draft, taken) : undefined,
    nameTaken,
  };
}

/** The typed name is one this project's Stages already have: said under the field as it is typed, not first at the press. */
export function stageNameTaken(typed: string, taken: ReadonlyArray<string>): boolean {
  const slug = stageSlug(typed.trim());
  return slug.length > 0 && taken.some((other) => stageSlug(other) === slug);
}

/**
 * The name a new Stage starts with, a real one the person may keep: `Stage` for a project's first,
 * then `Stage 2`, `Stage 3`… by how many it has, the first of them the project hasn't taken.
 */
export function newStageName(taken: ReadonlyArray<string>, stages: number): string {
  const slugs = new Set(taken.map(stageSlug));
  const first = "Stage";
  if (stages === 0 && !slugs.has(stageSlug(first))) return first;
  for (let n = Math.max(2, stages + 1); ; n += 1) {
    const name = `${first} ${String(n)}`;
    if (!slugs.has(stageSlug(name))) return name;
  }
}

/**
 * What a new Stage's start sends HQ beside its project, all inside `environment` as HQ reads it:
 * its name, its source (`{}` is main, so a gone Stage's branch is not taken over it) and its rule.
 * `recipeHead` is the commit whose setup files the sheet showed.
 */
export function stageStartOf(
  draft: StageDraft,
  recipeHead: string | undefined,
):
  | undefined
  | {
      readonly recipeHead: string;
      readonly environment: {
        readonly name: string;
        readonly source: { readonly branch?: string };
        readonly afterMerge: StageRule;
      };
    } {
  if (!recipeHead) return undefined;
  const source = draftSource(draft);
  return {
    recipeHead,
    environment: {
      name: stageSlug(draft.name),
      source: source.kind === "branch" ? { branch: source.branch } : {},
      afterMerge: draft.rule,
    },
  };
}

/**
 * A Stage named as its page names it (`environmentTitle`): its `title` ("Stage", "Demo") and the
 * same inside a sentence (`it`: "the Stage", "Demo"), never HQ's lowercase environment name.
 */
export function stageSaid(name: string): { readonly title: string; readonly it: string } {
  const title = environmentTitle("stage", name);
  return { title, it: title === "Stage" ? "the Stage" : title };
}

/**
 * Whether a read environment is a Stage whose removal starts here. HQ sends no Stage record for one
 * that moved, since nobody here reaches its project.
 */
export const isRemovableStage = (environment: {
  readonly tier: string;
  readonly stage?: unknown;
  readonly elsewhereSince?: string | undefined;
}): boolean =>
  environment.tier === "stage" &&
  (environment.stage !== undefined || environment.elsewhereSince !== undefined);

/**
 * What removing one Stage does, in its row's and its delete dialog's words (`ZeropsDeleteDialog`):
 * what goes with it (its Zerops project with its services and data where HQ created that project,
 * else only Mate's hold on it), what stays, and its row while HQ removes it. Every Stage's dialog
 * asks its name typed.
 */
export function stageRemovalSaid(stage: {
  readonly name: string;
  /** Its Zerops project's name, where the reader's list holds it. */
  readonly project: string | undefined;
  readonly deleteProject: boolean;
  /** Another organization has its project now: only its record here goes, and no name is typed. */
  readonly movedAway?: boolean;
  /** The Mate this Stage holds as its own, which goes with it (HQ removes it only so). */
  readonly mate?: string | undefined;
  /** That Mate's deletion, and whose Continue it waits for as the member list calls them. */
  readonly mateDeletion?: MateDeletion;
  readonly mateWaitsOnName?: string | undefined;
}): {
  /** The row's line: what goes with it. */
  readonly line: string;
  /** The row's line while HQ removes it. */
  readonly going: string;
  /** The name the dialog asks typed: every Stage asks it, an adopted one too, as a Stage can hold
   * data that matters more than a developer's (Karel, 12-20 ~10:00). */
  readonly name: string;
  readonly words: {
    readonly title: string;
    readonly body: string;
    readonly submit: string;
    readonly pending: string;
  };
} {
  const project =
    stage.project === undefined ? "Its Zerops project" : `Its Zerops project ${stage.project}`;
  const { title } = stageSaid(stage.name);
  // A Stage holding its own Mate goes with that Mate's workspace, its own Zerops project.
  const whole = stage.deleteProject || stage.mate !== undefined;
  const goes =
    stage.movedAway === true
      ? MOVED_AWAY_REMOVAL_BODY
      : whole
        ? `${project} goes from Zerops with its services and data. This can't be undone.`
        : `${project} stays in Zerops as it is; Mate stops deploying to it.`;
  return {
    line:
      stage.movedAway === true
        ? MOVED_AWAY_REMOVAL_LINE
        : whole
          ? "Its services and their data go with it"
          : "Its services keep running on the Platform",
    // Its page's Remove row says the one word its head and its row on the project say (§1), unless
    // its Mate's deletion waits for a person.
    going:
      stage.mateDeletion?.kind === "waiting"
        ? mateDeletionWaitLine(stage.mateDeletion, stage.mateWaitsOnName).text
        : STAGE_BEING_REMOVED,
    name: title,
    words: {
      title: `Remove ${title}?`,
      body:
        (stage.mate === undefined
          ? ""
          : stage.movedAway === true
            ? `${title} holds its own Mate ${stage.mate}, which goes with it. `
            : `${title} holds its own Mate ${stage.mate}, which goes with it: its conversations and anything it hasn't pushed. `) +
        `${goes} Production, the merged code and every change stay as they are.`,
      submit: `Remove ${title}`,
      pending: "Removing…",
    },
  };
}

/** One repository a Stage runs, as its Deploys lists it: the commit, what put it there and who, and when. */
export interface StageDeployRow {
  readonly key: string;
  readonly title: string;
  readonly line: string;
  /** When, ISO 8601; `null` where HQ does not know. */
  readonly at: string | null;
}

/** What put a commit on a Stage, said from its source's name; a cause HQ adds later is said as HQ names it. */
function stageCauseSaid(cause: string, source: string): string {
  switch (cause) {
    case "push":
      return `Pushed to ${source}`;
    case "merge":
      return "Merged";
    case "update":
      return "Update pressed";
    case "source":
      return `Source set to ${source}`;
    case "follow":
      return "Its rule moved it";
    case "added":
      return "Built when the Stage was added";
    case "migrated":
      return "Already running";
    default:
      return cause;
  }
}

type StageJobs = CanonicalProjectFlow["stageEnvironments"][number]["jobs"];

/**
 * HQ's words for each service whose newest deploy, of `sha`, left the version somebody put there by
 * hand: it gave way to the older deploy of the same code, where another code's would be a move on.
 */
function leftByHand(jobs: StageJobs, sha: string): ReadonlyArray<string> {
  const newest = new Map<string, HqJob>();
  for (const job of jobs)
    if (job.kind === "deploy" && job.service !== null && !newest.has(job.service))
      newest.set(job.service, job);
  return [...newest.values()].flatMap((job) => {
    const before = jobs.find(({ id }) => id === job.supersededBy);
    return job.sha === sha &&
      deployStand(job) === "gave-way" &&
      before?.service === job.service &&
      before.sha === sha &&
      job.reason !== null
      ? [job.reason.replace(/\.$/u, "")]
      : [];
  });
}

/**
 * What a Stage that builds a branch runs, one row per repository from HQ's selection: the short
 * commit, what put it there, who (HQ's own move says automatically), Behind its branch while the
 * branch moved past it, first HQ's words for a service that commit left on a version put there by
 * hand. `undefined` for a Stage that builds main, whose Deploys are main's merged
 * changes, and before HQ carries the Stage.
 */
export function stageDeploysOf(
  stage: HqStage | undefined,
  nameOf: (by: string) => string | undefined,
  /** The Stage's deploys, newest first. */
  jobs: StageJobs = [],
): ReadonlyArray<StageDeployRow> | undefined {
  if (stage === undefined || stage.source.kind === "main") return undefined;
  const source = stageSourceName(stage.source);
  const many = stage.selection.length > 1;
  return stage.selection.map((entry) => ({
    key: entry.repo,
    title: many ? `${entry.repo} ${entry.sha.slice(0, 7)}` : entry.sha.slice(0, 7),
    // A left service, then Behind lead: it is what the row's one line keeps where it is cut.
    line: [
      ...leftByHand(jobs, entry.sha),
      ...(entry.behind ? [`Behind ${source}`] : []),
      stageCauseSaid(entry.cause, source),
      entry.by === null ? "automatically" : `by ${nameOf(entry.by) ?? "someone on the project"}`,
    ].join(" · "),
    at: entry.at,
  }));
}

/**
 * Where a Stage's removal stands for the person reading its page: HQ's own standing of
 * `stage_removal` on the Stage's environment, the same on every device and after a reload, and
 * `started`, the start this page made and HQ took, until HQ's navigation shows it. `going` holds
 * its Remove; `failed` is the removal HQ shows failed, unless this page started a newer one.
 */
export function stageRemovalStands(
  standing: HqOperationStanding,
  started: string | undefined,
): {
  readonly going: boolean;
  readonly failed: Extract<HqOperationStanding, { kind: "failed" }> | undefined;
} {
  const failed =
    standing.kind === "failed" && (started === undefined || standing.id === started)
      ? standing
      : undefined;
  const going = standing.kind === "going" || (started !== undefined && failed === undefined);
  return { going, failed };
}
