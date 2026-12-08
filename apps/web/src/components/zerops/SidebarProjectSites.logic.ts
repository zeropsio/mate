/**
 * A project's places on its row: the environment tag that speaks only when a place is not calm,
 * and the globe's shortcut to production.
 *
 * The tag says one thing, the highest of: production down; an environment that did not come up;
 * a Stage deploy or release that failed; a release going out or Production deploying;
 * a Stage deploy after a merge; a place coming up; what this tab watched land, for `LANDING_MS`.
 *
 * Pure: no clock of its own, no platform globals.
 */
import {
  PRODUCTION_FAILED,
  PRODUCTION_RELEASING,
  productionStanding,
} from "@t3tools/client-runtime/zerops/work/placeLine";
import { hqOperationOf } from "@t3tools/client-runtime/data";
import {
  buildWords,
  changeOnStage,
  comingLine,
  offered,
  type AppAddress,
} from "@t3tools/client-runtime/zerops";

import type { HqJob, HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";

import { chipFace, type ChipDot, type ProductionChip } from "./SidebarProductionChip.logic";
import type { HeadingLanding, HeadingLineInput } from "./SidebarHeadingLine.logic";

/** The tag's ink: red while production is down, amber for trouble, busy while moving, ok once landed. */
export type SitesTone = "red" | "amber" | "busy" | "ok";

export interface SitesStatus {
  readonly tone: SitesTone;
  /** The tag's word. */
  readonly word: string;
  /** The whole state in a sentence: its tooltip and its accessible name. */
  readonly sentence: string;
  readonly dot: ChipDot;
  /** The section of the addresses it speaks of (`SitesSection.key`). */
  readonly section: string;
}

const PRODUCTION = "production";
/** A stage's section, by its name in any case: the heading line speaks of it by its title. */
const stageKey = (name: string) => `stage:${name.toLocaleLowerCase("en")}`;

const DOT: Record<SitesTone, ChipDot> = {
  red: "failed",
  amber: "attention",
  busy: "spinner",
  ok: "ok",
};

const status = (tone: SitesTone, word: string, sentence: string, section: string): SitesStatus => ({
  tone,
  word,
  sentence,
  section,
  dot: DOT[tone],
});

/** "fact · rest", the heading line's way of saying a fact and what follows it. */
const sentenceOf = (fact: string, rest: string | undefined) =>
  rest === undefined || rest.length === 0 ? fact : `${fact} · ${rest}`;

/** "Stage", or the stage's own name where the project has several. */
const stageWord = (stages: HeadingLineInput["stages"], name: string) =>
  stages.length > 1 ? environmentTitle("stage", name) : "Stage";

/** The setups an application's operation runs that the tag says while they run. */
const SETUP_KINDS = ["environment", "deploy_key"] as const;
export type ApplicationSetup = (typeof SETUP_KINDS)[number];

/**
 * The setup HQ's navigation shows running on the application, to every device: a stage or a
 * production being added (`environment`) or a deploy key set up or renewed (`deploy_key`), open
 * or waiting on its maker. *Put it live* says itself after the project's name.
 */
export function applicationSetupOf(
  operation: HqOperation | undefined,
): ApplicationSetup | undefined {
  return SETUP_KINDS.find((kind) => {
    const standing = hqOperationOf(operation, kind).kind;
    return standing === "going" || standing === "waiting";
  });
}

const SETUP_WORDS: Readonly<Record<ApplicationSetup, string>> = {
  environment: "An environment is being set up",
  deploy_key: "Its deploy key is being set up",
};

export interface SitesStageDeploy {
  readonly tier: "stage";
  readonly name: string;
  readonly jobs: ReadonlyArray<HqJob>;
}

/** The Stage jobs that the merge status reads, with each Stage's section name. */
export function stageMergeDeploys(
  stages: ReadonlyArray<{
    readonly name: string;
    readonly deploys: ReadonlyArray<HqJob> | undefined;
  }>,
): ReadonlyArray<SitesStageDeploy> {
  return stages.flatMap(({ name, deploys }) =>
    deploys === undefined || deploys.length === 0 ? [] : [{ tier: "stage", name, jobs: deploys }],
  );
}

/**
 * One tag for all the stages, with a failure taking precedence over a deploy under way. Each merged
 * change is the one HQ names on its merge's job, at the job's `ref`: a merge HQ named no change for
 * (a push to main on GitHub) says nothing here.
 */
function stageDeployStatus(
  deploys: ReadonlyArray<SitesStageDeploy> | undefined,
): SitesStatus | undefined {
  let busy: SitesStatus | undefined;
  for (const stage of deploys ?? []) {
    const merged = new Map<string, string>();
    for (const job of stage.jobs)
      if (job.cause === "merge" && job.ref !== null && job.change != null)
        merged.set(job.ref, job.change.title);
    for (const [mergedSha, title] of merged) {
      const state = changeOnStage({ mergedSha }, [stage], "current-merge");
      if (state === undefined || state.kind === "live") continue;
      const words = buildWords({ place: "stage", title, state });
      const section = stageKey(stage.name);
      if (state.kind === "failed") return status("amber", words.title, words.line, section);
      busy ??= status("busy", "Deploying on Stage", words.line, section);
    }
  }
  return busy;
}

interface SitesStatusInput {
  readonly prodChip: ProductionChip | undefined;
  readonly stageChip: ProductionChip | undefined;
  readonly line: HeadingLineInput | undefined;
  /** What this tab watched land, while it stands (`useHeadingLine`). */
  readonly landing: HeadingLanding | undefined;
  /** The setup HQ runs on the application (`applicationSetupOf`). */
  readonly setup?: ApplicationSetup | undefined;
  readonly mergeDeploys?: ReadonlyArray<SitesStageDeploy> | undefined;
}

/**
 * The environment tag, or nothing while every place is calm, and nothing for Production while
 * HQ's Put it live of the project runs: the release says itself in the pill and on the Board, and
 * the menu's row stays as it was (P66).
 */
export function projectSitesStatus(
  input: SitesStatusInput & { readonly releasing?: boolean | undefined },
): SitesStatus | undefined {
  const status = sitesStatus(input);
  return input.releasing === true && status?.tone === "busy" && status.section === PRODUCTION
    ? undefined
    : status;
}

function sitesStatus(input: SitesStatusInput): SitesStatus | undefined {
  const { prodChip, stageChip, landing } = input;
  const git = prodChip?.git ?? stageChip?.git;

  const production = input.line?.production;
  const stages = input.line?.stages ?? [];
  if (prodChip?.state === "down") {
    return status("red", "Down", chipFace(prodChip).words, PRODUCTION);
  }
  if (production?.coming?.kind === "failed") {
    const fact = sentenceOf("Production didn’t come up", production.coming.reason);
    return status("amber", "Didn’t come up", fact, PRODUCTION);
  }
  const stageDeploy = stageDeployStatus(input.mergeDeploys);
  if (stageDeploy?.tone === "amber") return stageDeploy;
  for (const stage of stages) {
    if (stage.coming?.kind !== "failed") continue;
    const fact = `${stageWord(stages, stage.name)} didn’t come up`;
    return status(
      "amber",
      "Didn’t come up",
      sentenceOf(fact, stage.coming.reason),
      stageKey(stage.name),
    );
  }

  if (prodChip?.git === undefined && prodChip?.state === "failed") {
    const standing = productionStanding({ chip: prodChip });
    const words =
      prodChip.version === undefined
        ? standing.text
        : `${standing.text} · still runs ${prodChip.version}`;
    return status("amber", PRODUCTION_FAILED, words, PRODUCTION);
  }
  if (git !== undefined)
    return git.blocked || git.standing === "partly" || git.standing === "refused"
      ? status(
          "amber",
          "Push needs attention",
          git.line,
          prodChip?.git !== undefined ? PRODUCTION : stageKey("Stage"),
        )
      : git.standing === "pushing"
        ? status(
            "busy",
            "Pushing",
            git.line,
            prodChip?.git !== undefined ? PRODUCTION : stageKey("Stage"),
          )
        : undefined;
  if (prodChip?.state === "releasing") {
    const standing = productionStanding({ chip: prodChip });
    const word =
      prodChip.next === undefined ? "Deploying" : (standing.label ?? PRODUCTION_RELEASING);
    return status("busy", word, chipFace(prodChip).words, PRODUCTION);
  }
  if (production?.building === true) {
    return status("busy", "Deploying", "Production is deploying", PRODUCTION);
  }
  if (production?.coming?.kind === "coming") {
    const line = comingLine("Production", production.coming);
    return status("busy", "Coming up", sentenceOf(line.fact, line.rest), PRODUCTION);
  }
  if (stageDeploy !== undefined) return stageDeploy;
  for (const stage of stages) {
    if (stage.coming?.kind !== "coming") continue;
    const line = comingLine(stageWord(stages, stage.name), stage.coming);
    return status("busy", "Coming up", sentenceOf(line.fact, line.rest), stageKey(stage.name));
  }
  if (input.setup !== undefined)
    return status("busy", "Setting up", SETUP_WORDS[input.setup], stageKey("Stage"));
  // No line to read: the stages' chip still says one is being set up.
  if (input.line === undefined && stageChip?.state === "creating") {
    return status("busy", "Coming up", chipFace(stageChip).words, stageKey("Stage"));
  }
  if (landing?.kind === "live") {
    const { text } = productionStanding({ chip: { state: "ok", version: landing.version } });
    return status("ok", text, `${text} · just now`, PRODUCTION);
  }
  if (landing?.kind === "up") {
    return status(
      "ok",
      `${landing.name} is up`,
      `${landing.name} is up · just now`,
      stageKey(landing.name),
    );
  }
  return undefined;
}

/** A modifier-click opens Production directly when the application offers exactly one address. */
export function productionShortcut(addresses: ReadonlyArray<AppAddress>): AppAddress | undefined {
  const production = addresses.filter(
    (address) => address.place === "production" && offered(address),
  );
  return production.length === 1 ? production[0] : undefined;
}
