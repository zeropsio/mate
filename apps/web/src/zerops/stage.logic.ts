/**
 * A Stage's own facts in the words its row, its Add a Stage sheet and its settings say them: what it
 * builds from, when it builds, whether it runs its source's head, and what a form sends HQ. A Stage
 * is its own Zerops project; each one has its source (`main` or a branch people push to) and its
 * After merge rule, every push by default (Karel, 2026-12-19). A Mate's main preview is no Stage.
 *
 * Pure.
 */
import type { HqOperationStanding } from "@t3tools/client-runtime/data";
import type { StageOfRow } from "@t3tools/client-runtime/zerops";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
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
}

/** `every push`, `manually`; a value HQ adds later is said as HQ names it. */
export function stageRuleWord(value: HqFollowValue | string): string {
  return stageRuleSaid(value);
}

export function stageRowOf(stage: HqStage | undefined): StageRowFacts | undefined {
  if (stage === undefined) return undefined;
  const behind = stage.selection.some((entry) => entry.behind);
  return {
    source: stageSourceName(stage.source),
    rule: stageRuleWord(stage.follow.afterMerge),
    behind,
    update: behind && stage.may.includes("update"),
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
  return rule === "every-push"
    ? { title: "Every push", line: `Right away, each time ${source} moves. Built-in.` }
    : {
        title: "Only manually",
        line: `It stays on what it runs and shows Behind ${source} until someone presses Update ${name}.`,
      };
}

/**
 * Why Git would not take `branch` as a branch's name (`git check-ref-format --branch`'s rules a
 * person meets), or `undefined` for a name it takes. HQ checks it again (`bad_branch`).
 */
export function branchProblem(branch: string): string | undefined {
  const name = branch.trim();
  if (name.length === 0) return "Name the branch.";
  if (name === "main") return "That is main: choose main above.";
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
 */
export function stageStartOf(draft: StageDraft): {
  readonly environment: {
    readonly name: string;
    readonly source: { readonly branch?: string };
    readonly afterMerge: StageRule;
  };
} {
  const source = draftSource(draft);
  return {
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

/** A Stage's removal on its own page: its section and row, as the project's Delete row stands. */
export const STAGE_REMOVAL_WORDS = {
  section: "Stage",
  row: "Remove",
} as const;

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
  /** The Mate this Stage holds as its own, which goes with it (HQ removes it only so). */
  readonly mate?: string | undefined;
}): {
  /** The row's line: what goes with it. */
  readonly line: string;
  /** The row's press, which opens the dialog. */
  readonly open: string;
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
  const goes = whole
    ? `${project} goes from Zerops with its services and data. This can't be undone.`
    : `${project} stays in Zerops as it is; Mate stops deploying to it.`;
  return {
    line: whole
      ? "Its Zerops project, services and data go with it"
      : "Its Zerops project stays in Zerops",
    open: `Remove ${title}…`,
    // Its page's Remove row says the one word its head and its row on the project say (§1).
    going: STAGE_BEING_REMOVED,
    name: title,
    words: {
      title: `Remove ${title}?`,
      body:
        (stage.mate === undefined
          ? ""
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

/**
 * What a Stage that builds a branch runs, one row per repository from HQ's selection: the short
 * commit, what put it there, who (HQ's own move says automatically), Behind its branch while the
 * branch moved past it. `undefined` for a Stage that builds main, whose Deploys are main's merged
 * changes, and before HQ carries the Stage.
 */
export function stageDeploysOf(
  stage: HqStage | undefined,
  nameOf: (by: string) => string | undefined,
): ReadonlyArray<StageDeployRow> | undefined {
  if (stage === undefined || stage.source.kind === "main") return undefined;
  const source = stageSourceName(stage.source);
  const many = stage.selection.length > 1;
  return stage.selection.map((entry) => ({
    key: entry.repo,
    title: many ? `${entry.repo} ${entry.sha.slice(0, 7)}` : entry.sha.slice(0, 7),
    line: [
      stageCauseSaid(entry.cause, source),
      entry.by === null ? "automatically" : `by ${nameOf(entry.by) ?? "someone on the project"}`,
      ...(entry.behind ? [`behind ${source}`] : []),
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

/** A project page's Stage Updates, by the Stage's environment name: on their way, or why one failed. */
export type StageUpdatesState = Readonly<
  Record<
    string,
    { readonly kind: "updating" } | { readonly kind: "failed"; readonly words: string }
  >
>;

/** An Update pressed on `environment`: `null` while that Stage's own is on its way, another Stage's never holds it. */
export function stageUpdateStarted(
  state: StageUpdatesState,
  environment: string,
): StageUpdatesState | null {
  return state[environment]?.kind === "updating"
    ? null
    : { ...state, [environment]: { kind: "updating" } };
}

/** HQ answered `environment`'s Update: gone from the state, or failed in `words`. */
export function stageUpdateEnded(
  state: StageUpdatesState,
  environment: string,
  words: string | null,
): StageUpdatesState {
  const { [environment]: _ended, ...rest } = state;
  return words === null ? rest : { ...rest, [environment]: { kind: "failed", words } };
}
