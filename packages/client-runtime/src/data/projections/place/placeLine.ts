/**
 * A place's line: how each Stage and the Production of an application stand, as one answer every
 * surface reads (the menu's chips and jump box, Places, Overview and the place page). The chip of
 * a place is its word alone, and the whole of it turns when something is wrong: amber while the
 * last release or deploy did not go through and the old one still serves, red while it is down,
 * hollow while it is stopped on purpose (the owner, 2026-09-29: "the whole tag should get like
 * reddish when something is wrong.. so you'd have two badges one for prod, one for stage(s)").
 *
 * Every fact comes from the application's flow (`applicationFlow`), the platform's projects and
 * services, the places' addresses and HQ's releases, and a chip is said only once what decides it
 * is read: until then it is unknown, and a surface draws, where only HQ's releases answer is
 * missing, what the platform alone says; else nothing. How a chip is drawn (its tone, dot and
 * words) is each surface's own.
 *
 * @module data/projections/place/placeLine
 */
import {
  CHECKING_WHAT_RUNS,
  deployActivatedAt,
  deployBuilding,
  type Deployment,
} from "../../../zerops/flow/deployment.ts";
import type { GitDelivery } from "../../../zerops/gitDelivery.ts";
import {
  groupFlow,
  type GroupFlowProduction,
  type GroupFlowStop,
  type GroupFlowStopInput,
} from "../../../zerops/groupFlow.ts";
import { nameUnderApp } from "../../../zerops/groups.ts";
import type { Shown } from "../../../zerops/knowledge/known.ts";
import { summarizeEnvironmentServices } from "../../../zerops/environmentSummary.ts";
import type { ReleaseFailure } from "../../../zerops/releaseFacts.ts";
import { stageLacksSentence, type StageLacks } from "../../../zerops/stageLacks.ts";
import { releaseLiveAt } from "../../../zerops/releaseEnded.ts";
import type { ReleaseEndedEvent } from "../../../zerops/projectFlow.ts";
import { changesCountWords } from "../../../zerops/projectAttention.ts";
import { UNTOLD_WORDS } from "../../../zerops/phaseWords.ts";
import {
  platformMoves,
  platformWork,
  serviceStands,
  serviceStatusIn,
  unknownSaying,
  type BareServiceWord,
  type ProjectStatus,
  type ServiceStatus,
} from "../../../zerops/platformStatus.ts";
import { productionStanding } from "../../../zerops/work/placeLine.ts";
import type { ProjectionReads } from "../../store.ts";
import { applicationFlow, type ApplicationFlowKey } from "../applicationFlow.ts";
import { knownStructure } from "../../families/hqNavigation.ts";
import { placedInApplication } from "../hqNavigation.ts";
import { hqOperationOf } from "../hqOperation.ts";
import { placeCreations } from "../placeOperations.ts";
import { releaseOfProject } from "../project/projectRelease.ts";
import { projectFlow } from "../projectFlow.ts";
import { projectServices } from "../services.ts";
import { placeAddressesOf } from "./applicationPlaces.ts";
import { releasesEnded } from "../releasesEnded.ts";

/** The platform's word on a stop's project or a service serving it, where it does not serve by it. */
export interface PlatformBlock {
  /** The service's hostname, or `project`. */
  readonly object: string;
  /** The platform's word, decoded. */
  readonly status: ServiceStatus | ProjectStatus;
}

/** How a stop stands on the platform, by what serves it. */
export type StopServing =
  /** Nothing on the platform says it does not serve. */
  | { readonly kind: "serving" }
  /** Somebody stopped it: the project, or every service that serves it. */
  | { readonly kind: "stopped" }
  /** The platform marks these serving services failed: nothing is served through them. */
  | { readonly kind: "down"; readonly services: ReadonlyArray<string> }
  /** The platform is at work on it (`platformMoves`): stopping, starting, restarting, creating. */
  | { readonly kind: "moving"; readonly platform: PlatformBlock }
  /** Not read, or in a state that says neither: `blocked` names the word that says neither. */
  | { readonly kind: "unknown"; readonly blocked?: PlatformBlock };

/**
 * How a stop stands, read off what serves it: the runtimes behind its public routes, or every
 * runtime where no route is public. A database whose upgrade failed, or a worker no route reaches,
 * takes no page down; a serving runtime the platform marks failed does. Stopped is the project
 * stopped, or every serving runtime stopped: one stopped beside another that serves still serves.
 * A runtime serves only while it runs: one the platform is at work on (being created, stopped,
 * restarted) says that work, and one in a word Mate does not know leaves the stop unknown, named
 * by it. A project's status other than active or stopped reads the same.
 */
function stopServing(input: {
  readonly projectStatus: ProjectStatus | undefined;
  readonly services:
    | ReadonlyArray<{
        readonly hostname: string;
        readonly status: ServiceStatus;
        readonly runtime: boolean;
      }>
    | undefined;
  /** Its public routes, each by the service it reaches. */
  readonly routes: ReadonlyArray<{ readonly service: string }>;
}): StopServing {
  if (input.projectStatus !== undefined) {
    const project = input.projectStatus;
    if (project === "STOPPED") return { kind: "stopped" };
    if (project !== "ACTIVE") return notServing({ object: "project", status: project });
  }
  if (input.services === undefined) return { kind: "unknown" };
  const runtimes = input.services.filter((service) => service.runtime);
  const routed = new Set(input.routes.map((route) => route.service));
  const behindRoutes = runtimes.filter((service) => routed.has(service.hostname));
  const serving = behindRoutes.length > 0 ? behindRoutes : runtimes;
  if (serving.length === 0) return { kind: "serving" };
  const failed = serving
    .filter(({ status }) => serviceStands(status) === "failed")
    .map(({ hostname }) => hostname);
  if (failed.length > 0) return { kind: "down", services: failed };
  if (serving.every(({ status }) => serviceStands(status) === "stopped"))
    return { kind: "stopped" };
  const moving = serving.find(({ status }) => {
    const stands = serviceStands(status);
    return stands !== "running" && stands !== "stopped";
  });
  return moving === undefined
    ? { kind: "serving" }
    : notServing({ object: moving.hostname, status: moving.status });
}

/** A word that is neither active nor stopped: the platform's work, else a state nobody can read. */
const notServing = (platform: PlatformBlock): StopServing =>
  platformMoves(platform.status)
    ? { kind: "moving", platform }
    : { kind: "unknown", blocked: platform };

/** A service's words that are a running deploy's own: it waits for its first code, or is swapped. */
const DEPLOY_WORDS: ReadonlySet<BareServiceWord> = new Set([
  "NEW",
  "READY_TO_DEPLOY",
  "CREATING",
  "UPGRADING",
]);

/**
 * How a stop stands while a deploy runs on it: a word the deploy itself brings (`DEPLOY_WORDS`) is
 * the deploy's to say (`stopComing`), never a state of its own.
 */
const underDeploy = (serving: StopServing, deploying: boolean): StopServing => {
  const platform =
    serving.kind === "moving"
      ? serving.platform
      : serving.kind === "unknown"
        ? serving.blocked
        : undefined;
  return deploying &&
    platform !== undefined &&
    platform.object !== "project" &&
    serviceStatusIn(platform.status as ServiceStatus, DEPLOY_WORDS)
    ? { kind: "serving" }
    : serving;
};

export type ChipLabel = "prod" | "stage";

export type ChipState =
  | "ok"
  | "waiting"
  | "releasing"
  | "failed"
  | "down"
  | "stopped"
  | "creating"
  | "empty"
  | "unverified"
  /** A Stage whose services read a value its vault lacks (`lacks`). */
  | "lacking"
  /** That Stage while HQ restarts what reads the value it was given. */
  | "restarting"
  /** Another organization has its project now: nothing here reaches it. */
  | "moved-away"
  /** The platform is at work on it: `platform` names the work. */
  | "moving"
  /** The platform says neither serving nor stopped: `platform` names its word. */
  | "unknown";

/** What a chip says: its stops, their state and the facts that state names. */
export interface ProductionChip {
  readonly git?: GitDelivery;
  readonly label: ChipLabel;
  readonly state: ChipState;
  readonly readLine?: string;
  /** What serves now: a release's tag, a hand-made name, a stage's branch. */
  readonly version?: string;
  /** While failed: HQ cannot tell how the release ended. */
  readonly releaseUnknown?: true;
  /** What is on its way, while releasing — and while down or stopped, where one is. */
  readonly next?: string;
  /** The release `next` rolls production back to, where it is a roll back: it is said by it. */
  readonly rollsBackTo?: string;
  /** Changes merged and not live, while they wait — and while down or stopped. */
  readonly waiting?: number;
  /** Whether `waiting` is only how many at least: HQ stopped counting. */
  readonly waitingAtLeast?: true;
  readonly changeCount?: number | undefined;
  /**
   * Production's services whose commit cannot be told, while it serves: the chip says so where it
   * would say healthy.
   */
  readonly untold?: ReadonlyArray<string>;
  /** The stage chip over several stages: each by its name, in the state it is in. */
  readonly stages?: ReadonlyArray<{
    readonly name: string;
    readonly state: ChipState;
    readonly platform?: PlatformBlock | undefined;
  }>;
  /** While moving: the work's word. While unknown: the word that keeps it so. */
  readonly platform?: PlatformBlock;
  /** While moving: that work as a place says it, "Restarting". */
  readonly work?: string;
  /** While lacking or restarting: the values. */
  readonly lacks?: StageLacks;
}

type ChipView =
  | { readonly kind: "none" }
  /**
   * Not all of it read. `partial` is what the platform alone says while HQ has not answered the
   * releases.
   */
  | { readonly kind: "unknown"; readonly partial?: ProductionChip }
  | { readonly kind: "chip"; readonly chip: ProductionChip };

/**
 * What HQ said of the application's releases: answered (with what the failed release it read
 * says, for the fix's words), or not yet: its flow not read, not answered, or refused.
 */
export type ReleasesAnswer =
  | {
      readonly kind: "answered";
      readonly failure: ReleaseFailure | undefined;
      /** HQ's roll backs, by the tag each made: the release it rolls production back to. */
      readonly rollbacks: Readonly<Record<string, string>>;
    }
  | { readonly kind: "waiting" };

/** What is on its way, as a chip says it: a roll back by what it goes back to. */
function onItsWayWords(chip: ProductionChip): string | undefined {
  if (chip.next === undefined) return undefined;
  return productionStanding({ inFlight: chip.next, rollsBackTo: chip.rollsBackTo }).text;
}

const lowerFirst = (words: string) => `${words.charAt(0).toLowerCase()}${words.slice(1)}`;

const CHIP_TIER_WORD: Record<ProductionChip["label"], string> = {
  prod: "Production",
  stage: "Stage",
};

/** What else is true of a stop down or stopped: a release on its way, else changes waiting. */
function alongside(chip: ProductionChip): string | undefined {
  const coming = onItsWayWords(chip);
  if (coming !== undefined) return lowerFirst(coming);
  if (chip.waiting !== undefined) {
    return `${changesCountWords(chip.waiting, chip.waitingAtLeast === true, chip.changeCount)} waiting`;
  }
  return undefined;
}

/** One of several stages, in words: "qa is down", "qa's last deploy failed". */
function stagePhrase({
  name,
  state,
  platform,
}: NonNullable<ProductionChip["stages"]>[number]): string {
  switch (state) {
    case "moved-away":
      return `${name} moved to another organization`;
    case "moving":
      return `${name}: ${lowerFirst(movingWord(platform))}`;
    case "unverified":
      return `${name}: runtime not verified`;
    case "unknown":
      return `${name}: state unknown`;
    case "ok":
    case "waiting":
      return `${name} is healthy`;
    case "lacking":
      return `${name} is missing a value`;
    case "restarting":
      return `${name} is restarting`;
    case "releasing":
      return `${name} is deploying`;
    case "failed":
      return `${name}'s last deploy failed`;
    case "down":
      return `${name} is down`;
    case "stopped":
      return `${name} is stopped`;
    case "creating":
      return `${name} is being set up`;
    case "empty":
      return `nothing is deployed to ${name} yet`;
  }
}

/** Unknown, with the platform's word beside it: "unknown · api Upgrading". */
export function unknownWords(platform: PlatformBlock | undefined): string {
  return platform === undefined ? "unknown" : unknownSaying(platform.object, platform.status);
}

/** The platform's work on a place, in its word: "Restarting". */
export function movingWord(platform: PlatformBlock | undefined): string {
  return platform === undefined ? "Unknown" : platformWork(platform.status);
}

/** Healthy, unless a service runs a version no release made (`UNTOLD_WORDS`): then that, never healthy. */
function healthyWord(chip: ProductionChip): string {
  if (chip.untold === undefined) return "healthy";
  return lowerFirst(UNTOLD_WORDS.runs(chip.untold));
}

/**
 * A place's chip as one sentence, what the chip no longer draws included: its accessible name,
 * the jump box's words and the places tag's sentence (`projectSites`). A Git delivery says its own
 * line.
 */
export function chipWords(chip: ProductionChip): string {
  if (chip.git !== undefined) return chip.git.line;
  if (chip.stages !== undefined && chip.stages.length > 1) {
    return `Stages: ${chip.stages.map(stagePhrase).join(", ")}`;
  }
  const tier = CHIP_TIER_WORD[chip.label];
  const named = (rest: string) =>
    chip.version === undefined ? `${tier}, ${rest}` : `${tier} ${chip.version}, ${rest}`;
  switch (chip.state) {
    case "moved-away":
      return `${tier} moved to another organization`;
    case "unverified":
      return named(chip.readLine ?? "runtime not verified");
    case "moving":
      return named(lowerFirst(movingWord(chip.platform)));
    case "unknown":
      return named(unknownWords(chip.platform));
    case "lacking":
    case "restarting":
      return chip.lacks === undefined
        ? `${tier} is missing a value`
        : stageLacksSentence(tier, chip.lacks);
    case "ok":
      return named(healthyWord(chip));
    // What waits is the release's, said once on the heading's line: the place is healthy.
    case "waiting":
      return named(healthyWord(chip));
    case "releasing":
      return named(lowerFirst(onItsWayWords(chip) ?? "deploying"));
    // The release that did not go out is the line's; production still serves the one before.
    case "failed":
      return named(chip.label === "prod" ? healthyWord(chip) : "the last deploy failed");
    case "down":
    case "stopped": {
      const also = alongside(chip);
      return also === undefined ? `${tier} is ${chip.state}` : `${tier} is ${chip.state}, ${also}`;
    }
    case "creating":
      return `${tier} is being set up`;
    case "empty": {
      return `${tier}, nothing ${chip.label === "prod" ? "released" : "deployed"} yet`;
    }
  }
}

const NONE: ChipView = { kind: "none" };
const UNKNOWN: ChipView = { kind: "unknown" };

/**
 * The chip the platform's facts alone make, as HQ's releases answer stands: itself once answered;
 * while HQ has not answered, only partial — drawn where nothing is remembered, never remembered.
 */
function asReleasesStand(alone: ChipView, releases: ReleasesAnswer): ChipView {
  if (releases.kind === "answered") return alone;
  return alone.kind === "chip" ? { kind: "unknown", partial: alone.chip } : UNKNOWN;
}

const chipView = (chip: ProductionChip): ChipView => ({ kind: "chip", chip });

/** Only the facts a state names, so two draws of one state are one chip. */
function chipOf(
  label: ChipLabel,
  state: ChipState,
  facts: {
    readonly readLine?: string;
    readonly work?: string;
    readonly version?: string | undefined;
    readonly next?: string | undefined;
    readonly rollsBackTo?: string | undefined;
    readonly waiting?: number | undefined;
    readonly waitingAtLeast?: boolean;
    readonly changeCount?: number | undefined;
    readonly untold?: ReadonlyArray<string>;
    readonly platform?: PlatformBlock | undefined;
    readonly lacks?: StageLacks | undefined;
    readonly releaseUnknown?: boolean;
  } = {},
): ChipView {
  return chipView({
    label,
    state,
    ...(facts.readLine === undefined ? {} : { readLine: facts.readLine }),
    ...(facts.work === undefined ? {} : { work: facts.work }),
    ...(facts.version === undefined ? {} : { version: facts.version }),
    ...(facts.releaseUnknown === true ? { releaseUnknown: true as const } : {}),
    ...(facts.next === undefined ? {} : { next: facts.next }),
    ...(facts.next === undefined || facts.rollsBackTo === undefined
      ? {}
      : { rollsBackTo: facts.rollsBackTo }),
    ...(facts.waiting === undefined ? {} : { waiting: facts.waiting }),
    changeCount: facts.changeCount,
    ...(facts.waiting !== undefined && facts.waitingAtLeast === true
      ? { waitingAtLeast: true as const }
      : {}),
    ...(facts.untold === undefined || facts.untold.length === 0 ? {} : { untold: facts.untold }),
    ...(facts.platform === undefined ? {} : { platform: facts.platform }),
    ...(facts.lacks === undefined ? {} : { lacks: facts.lacks }),
  });
}

/** A Git delivery's chip: the shared standing is the verdict. */
function gitChip(label: ChipLabel, git: GitDelivery): ProductionChip {
  return {
    label,
    git,
    state:
      git.standing === "pushing"
        ? "releasing"
        : git.standing === "pushed"
          ? "ok"
          : git.standing === "refused" || git.standing === "partly" || git.standing === "unresolved"
            ? "failed"
            : "unverified",
    readLine: git.line,
    ...(git.version === undefined ? {} : { version: git.version }),
  };
}

/**
 * Production's chip, worst first: moved to another organization; being set up; down or stopped, from the platform alone and at
 * once — with a release on its way, or changes waiting, beside it, since those are true as well;
 * unknown while what runs or how its services stand is unread, and while HQ's releases answer is,
 * where it is coming — with what the platform alone says as its `partial`; a release on its way; a
 * release that failed, as `projectRelease` says it (amber: the old one still serves); nothing
 * released yet; changes waiting (nothing is wrong); healthy. No chip where the project has no
 * production.
 */
function productionChip(input: {
  readonly production: GroupFlowProduction;
  /** A deploy running on production: what it builds. */
  readonly building: { readonly to: string | undefined } | undefined;
  /** Changes merged and not live (`GroupFlowMain.notLive`). */
  readonly waiting: number;
  /** Whether that is only how many at least (`GroupFlowMain.notLiveAtLeast`). */
  readonly waitingAtLeast: boolean;
  readonly changeCount?: number | undefined;
  /** Production's services whose commit cannot be told (`ZeropsReleaseOffer.untold`). */
  readonly untold: ReadonlyArray<string>;
  readonly serving: StopServing;
  readonly releases: ReleasesAnswer;
  /** Production's last release ended without landing (`projectRelease.failed`): the chip's failed. */
  readonly releaseFailed: boolean;
  /** HQ still creates it (`applicationPlaceFacts`). */
  readonly beingMade: boolean;
  readonly movedAway: boolean;
}): ChipView {
  const { production } = input;
  if (input.movedAway) return chipOf("prod", "moved-away");
  if (production.kind === "creating") return chipOf("prod", "creating");
  // A production deployed outside Mate has no state anyone here read: no chip says one.
  if (production.kind === "absent" || production.kind === "unread" || production.kind === "outside")
    return NONE;
  if (production.stop.git !== undefined)
    return { kind: "chip", chip: gitChip("prod", production.stop.git) };
  // What production serves, also while a build runs: never the version being built.
  const served = production.stop.served?.label;
  const waiting = input.waiting > 0 ? input.waiting : undefined;
  const { serving, waitingAtLeast, untold, changeCount } = input;
  const rollsBack = (next: string | undefined) =>
    next === undefined || input.releases.kind !== "answered"
      ? undefined
      : input.releases.rollbacks[next];
  if (serving.kind === "down" || serving.kind === "stopped") {
    // A release tagged for production, or a deploy the platform runs on it.
    const next = production.kind === "releasing" ? production.tag : input.building?.to;
    return chipOf("prod", serving.kind, {
      version: served,
      next: next === served ? undefined : next,
      rollsBackTo: rollsBack(next),
      waiting,
      waitingAtLeast,
      changeCount,
    });
  }
  // Still being made: one word until its first release goes out, as a Stage's chip keeps it.
  if (
    input.beingMade &&
    served === undefined &&
    !input.releaseFailed &&
    input.building === undefined &&
    production.kind !== "releasing" &&
    production.kind !== "deploying"
  )
    return chipOf("prod", "creating");
  if (
    serving.kind === "unknown" &&
    !(production.kind === "checking" && production.stop.readFailed === true)
  )
    return serving.blocked === undefined
      ? UNKNOWN
      : chipOf("prod", "unknown", { version: served, platform: serving.blocked });
  if (serving.kind === "moving")
    return chipOf("prod", "moving", {
      version: served,
      platform: serving.platform,
      work: movingWord(serving.platform),
    });
  if (production.kind === "checking")
    return chipOf("prod", "unverified", { readLine: production.line });
  const chip = (): ChipView => {
    if (production.kind === "releasing") {
      return chipOf("prod", "releasing", {
        version: served,
        next: production.tag,
        rollsBackTo: rollsBack(production.tag),
      });
    }
    if (input.building !== undefined || production.kind === "deploying") {
      const next = input.building?.to;
      return chipOf("prod", "releasing", {
        version: served,
        next: next === served ? undefined : next,
        rollsBackTo: rollsBack(next),
      });
    }
    if (input.releaseFailed)
      return chipOf("prod", "failed", {
        version: served,
        untold,
        releaseUnknown:
          input.releases.kind === "answered" && input.releases.failure?.kind === "not-known",
      });
    if (served === undefined)
      return chipOf("prod", "empty", { waiting, waitingAtLeast, changeCount });
    if (waiting !== undefined)
      return chipOf("prod", "waiting", {
        version: served,
        waiting,
        waitingAtLeast,
        untold,
        changeCount,
      });
    return chipOf("prod", "ok", { version: served, untold });
  };
  return asReleasesStand(chip(), input.releases);
}

/**
 * A deploy running on a stop, as the platform pushed it: what it builds. What serves meanwhile is
 * the place's version (`placeVersion`).
 */
function buildingOf(
  deployment: Shown<Deployment> | undefined,
): { readonly to: string | undefined } | undefined {
  const building = deployBuilding(deployment);
  return building === undefined ? undefined : { to: building.version.label };
}

/** A stage's slot on the chip: a deploy's own name, else the branch it follows, else its commit. */
function stageVersion(stop: GroupFlowStop): string | undefined {
  const source = stop.source === "—" ? undefined : stop.source;
  return stop.version?.name ?? source ?? stop.version?.label;
}

/** One stage as the stage chip reads it: its name under the heading, its stop, how it serves. */
interface StageInput {
  readonly name: string;
  readonly stop: GroupFlowStop;
  readonly serving: StopServing;
  readonly movedAway: boolean;
}

/**
 * One stage, as a chip of its own would say it — what the stages' chip is made of, and what the
 * jump box says of each: stopped, or missing a value with whatever that brings down; down from the
 * platform; unknown while its last deploy or how it serves is unread; then where that deploy stands.
 */
function stageStopChip(input: {
  readonly stop: GroupFlowStop;
  readonly serving: StopServing;
  readonly releases: ReleasesAnswer;
  readonly movedAway: boolean;
}): ChipView {
  const { stop, serving } = input;
  if (input.movedAway) return chipOf("stage", "moved-away");
  if (stop.git !== undefined) return { kind: "chip", chip: gitChip("stage", stop.git) };
  const version = stageVersion(stop);
  if (serving.kind === "stopped") return chipOf("stage", "stopped", { version });
  if (stop.lacks !== undefined)
    return chipOf("stage", stop.lacks.restarting ? "restarting" : "lacking", {
      lacks: stop.lacks,
    });
  if (serving.kind === "down") return chipOf("stage", "down", { version });
  // Still being made: one word from the press until it runs, never the platform's "Unknown ·
  // weather Creating", "Not deployed yet" or "Checking…" (frame walk, 12-20).
  if (stop.beingMade !== undefined) return chipOf("stage", "creating");
  if (serving.kind === "unknown" && stop.readFailed !== true)
    return serving.blocked === undefined
      ? UNKNOWN
      : chipOf("stage", "unknown", { version, platform: serving.blocked });
  if (serving.kind === "moving")
    return chipOf("stage", "moving", {
      version,
      platform: serving.platform,
      work: movingWord(serving.platform),
    });
  if (stop.state === "checking")
    return chipOf("stage", "unverified", { readLine: stop.readLine ?? CHECKING_WHAT_RUNS });
  const state = stop.state;
  const chip = (): ChipView => {
    switch (state) {
      case "deploying":
        return chipOf("stage", "releasing", { version });
      case "failed":
        return chipOf("stage", "failed", { version });
      case "empty":
        return chipOf("stage", "empty");
      case "deployed":
        return chipOf("stage", "ok", { version });
    }
  };
  return asReleasesStand(chip(), input.releases);
}

/**
 * Several stages as one chip, in the worst state any of them is in: down, then missing a value,
 * then a failed deploy, then one deploying, restarting or moved by the platform. Stopped or empty only where every one is; one stopped beside another that
 * serves is nothing wrong. One another organization has says nothing of the rest.
 */
function severalStages(
  stages: ReadonlyArray<{ readonly name: string; readonly chip: ProductionChip }>,
): ProductionChip {
  const here = stages.filter(({ chip }) => chip.state !== "moved-away");
  const states = here.map(({ chip }) => chip.state);
  const state: ChipState =
    here.length === 0
      ? "moved-away"
      : states.includes("down")
        ? "down"
        : states.includes("lacking")
          ? "lacking"
          : states.includes("unverified")
            ? "unverified"
            : states.includes("unknown")
              ? "unknown"
              : states.includes("failed")
                ? "failed"
                : states.includes("releasing")
                  ? "releasing"
                  : states.includes("restarting")
                    ? "restarting"
                    : states.includes("moving")
                      ? "moving"
                      : states.every((each) => each === "stopped")
                        ? "stopped"
                        : states.every((each) => each === "empty")
                          ? "empty"
                          : "ok";
  return {
    label: "stage",
    state,
    stages: stages.map(({ name, chip }) => ({
      name,
      state: chip.state,
      ...(chip.platform === undefined ? {} : { platform: chip.platform }),
    })),
  };
}

/**
 * The stages' one chip: a stage as it stands (`stageStopChip`); several in the worst state of any
 * of them, each named (`severalStages`) — red at once where one is down, whatever of the others is
 * still unread; being set up where the first is on its way; no chip where the project has none.
 */
function stageChip(input: {
  readonly stages: ReadonlyArray<StageInput>;
  /** A stage is being created that the listing does not hold yet. */
  readonly beingCreated: boolean;
  readonly releases: ReleasesAnswer;
}): ChipView {
  const views = input.stages.map((stage) => ({
    name: stage.name,
    view: stageStopChip({ ...stage, releases: input.releases }),
  }));
  const [first] = views;
  if (first === undefined) return input.beingCreated ? chipOf("stage", "creating") : NONE;
  if (views.length === 1) return first.view;
  const read = views.flatMap(({ name, view }) =>
    view.kind === "chip" ? [{ name, chip: view.chip }] : [],
  );
  if (read.length === views.length) return chipView(severalStages(read));
  if (read.some(({ chip }) => chip.state === "down")) return chipView(severalStages(read));
  const drawn = views.flatMap(({ name, view }) =>
    view.kind === "chip"
      ? [{ name, chip: view.chip }]
      : view.kind === "unknown" && view.partial !== undefined
        ? [{ name, chip: view.partial }]
        : [],
  );
  return drawn.length === views.length
    ? { kind: "unknown", partial: severalStages(drawn) }
    : UNKNOWN;
}

/** The chip a surface draws: the one read, or — while unknown — what the platform alone says. */
function drawnChip(view: ChipView): ProductionChip | undefined {
  if (view.kind === "chip") return view.chip;
  return view.kind === "unknown" ? view.partial : undefined;
}

const RELEASES_WAITING: ReleasesAnswer = { kind: "waiting" };

/**
 * HQ's answer of the releases as every chip reads it: answered only once HQ answered them; while
 * they are unread or refused, a place says only what the platform says.
 */
function releasesAnswer(
  read:
    | {
        readonly releasesRead: "unread" | "answered" | "refused";
        readonly releaseFailure?: ReleaseFailure | undefined;
        readonly releases?:
          | ReadonlyArray<{ readonly tag: string; readonly rollbackOf?: string | undefined }>
          | undefined;
      }
    | undefined,
): ReleasesAnswer {
  if (read?.releasesRead !== "answered") return RELEASES_WAITING;
  return {
    kind: "answered",
    failure: read.releaseFailure,
    rollbacks: Object.fromEntries(
      (read.releases ?? []).flatMap(({ tag, rollbackOf }) =>
        rollbackOf === undefined ? [] : [[tag, rollbackOf] as const],
      ),
    ),
  };
}

/** What the platform says of a stop's project: its status, its services and its addresses. */
export interface PlatformItem {
  readonly status: ProjectStatus;
  readonly services?:
    | {
        readonly deployedAt: string | undefined;
        readonly statuses: ReadonlyArray<{
          readonly hostname: string;
          readonly status: ServiceStatus;
          readonly runtime: boolean;
        }>;
      }
    | undefined;
  /** Its addresses; absent while unread. */
  readonly addresses?:
    | ReadonlyArray<{ readonly service: string; readonly state: string }>
    | undefined;
}

const STOPPED_ITEM_SERVICES = { deployedAt: undefined, statuses: [] };

/**
 * A stop's project as the platform lists it: not active, nothing serves and nothing answers; active,
 * its services once read, and its addresses once they are.
 */
function platformItemOf(
  read: ProjectionReads,
  orgId: string,
  projectId: string,
): PlatformItem | undefined {
  const project = read.fact("project", projectId);
  if (project.kind !== "known") return undefined;
  const { status } = project.value;
  if (status !== "ACTIVE") return { status, services: STOPPED_ITEM_SERVICES, addresses: [] };
  const services = read.derived(projectServices, { orgId, projectId }).services;
  if (services === undefined) return { status };
  const place = placeAddressesOf(read, { orgId, projectId });
  return {
    status,
    services: summarizeEnvironmentServices(services),
    ...(place.state === "ready" || place.addresses.length > 0
      ? { addresses: place.addresses }
      : {}),
  };
}

/** The Zerops project a stop runs in: its environment's target, else the stop's own project. */
function stopProjectId(stop: GroupFlowStopInput): string | undefined {
  if (stop.row === undefined) return stop.id;
  return stop.row.target?.kind === "zerops" ? stop.row.target.projectId : undefined;
}

/** One Stage or the Production as its line says it. */
export interface PlaceLineFacts {
  /**
   * Its name in the menu's rows, jump box and stages' chip: its project's name under the
   * application (a devstage's Mate name), else the name HQ's environment row carries.
   */
  readonly name: string;
  /** How it serves, read off what serves it. */
  readonly serving: StopServing["kind"];
  /** The services the platform marks failed. */
  readonly down: ReadonlyArray<string>;
  /** When it took the version it serves. */
  readonly since: string | undefined;
  /** Its own chip; `undefined` while none is read. */
  readonly chip: ProductionChip | undefined;
  /** Whether it has an address not serving yet; `undefined` while its addresses are unread. */
  readonly addressPending: boolean | undefined;
  /** The platform runs a deploy on it. */
  readonly building: boolean;
  /**
   * What it runs is read. Until then its stop names the version HQ last put there, which may not
   * be the one that runs: no chip names it.
   */
  readonly versionRead: boolean;
  /** The version it runs, by name; `undefined` while that is unread, and where it runs none. */
  readonly version: string | undefined;
}

/** An application's places as their lines say them. */
export interface PlaceLineRead {
  /** HQ's answer of the application's releases, which every chip stands on. */
  readonly releases: ReleasesAnswer;
  /** Production's chip; `undefined` where it has none, or none is read. */
  readonly production: ProductionChip | undefined;
  /** The stages' one chip: each stage named, in the worst state any of them is in. */
  readonly stages: ProductionChip | undefined;
  /** The release on its way, where it is a roll back: production's line says what it goes back to. */
  readonly rollsBackTo: string | undefined;
  /** Each Stage and the Production, by its stop's id (`GroupFlowStop.id`). */
  readonly places: Readonly<Record<string, PlaceLineFacts>>;
}

const NO_UNTOLD: ReadonlyArray<string> = [];

/** What a stop runs is still to be read, or is being read for the first time. */
const awaitsVersion = (deployment: Shown<Deployment> | undefined): boolean =>
  deployment?.state === "unread" || deployment?.state === "reading";

/** The stop as its chip reads it: without a version while what it runs is unread. */
const asRead = (stop: GroupFlowStop, deployment: Shown<Deployment> | undefined): GroupFlowStop =>
  awaitsVersion(deployment) ? { ...stop, version: undefined, served: undefined } : stop;

/**
 * Every place of an application, its state and line as one answer: production's chip, each
 * stage's, the stages' one chip, how each serves and what failed there, its addresses being
 * published, when it took what it runs, and the release a roll back goes back to.
 */
export function applicationPlaceFacts(input: {
  /** The application's places as its flow reads them (`groupFlow`). */
  readonly flow: Pick<
    ReturnType<typeof groupFlow>,
    "production" | "stages" | "creatingStages" | "main"
  >;
  /** What the platform says of a stop's project, by the stop's id; `undefined` while unread. */
  readonly itemOf: (stopId: string) => PlatformItem | undefined;
  /** A stop's name under its application. */
  readonly nameOf: (stop: GroupFlowStop) => string;
  /** What runs on a stop as the platform pushed it, by the stop's id; `undefined` while unread. */
  readonly deploymentOf: (stopId: string) => Shown<Deployment> | undefined;
  /** HQ's read of the application's releases (`projectFlow`); `undefined` while unread. */
  readonly releases: Parameters<typeof releasesAnswer>[0];
  /** Production's last release ended without landing (`projectRelease.failed`). */
  readonly releaseFailed: boolean;
  /**
   * HQ's Put live still runs: its last step sends the first release, so a Production whose
   * services stand already with nothing on them is still being created.
   */
  readonly productionBeingMade?: boolean | undefined;
  /** Production's services whose commit cannot be told (`ZeropsReleaseOffer.untold`). */
  readonly untold: ReadonlyArray<string> | undefined;
  /** How the application's releases ended in Production (`releasesEnded`). */
  readonly ended?: ReadonlyArray<ReleaseEndedEvent> | undefined;
  /** Another organization has a stop's project now (`HqNavigationEnvironment.elsewhereSince`). */
  readonly movedAway?: ((stopId: string) => boolean) | undefined;
}): PlaceLineRead {
  const { flow, itemOf, nameOf, deploymentOf } = input;
  const movedAway = input.movedAway ?? (() => false);
  const releases = releasesAnswer(input.releases);
  const servingOf = (item: PlatformItem | undefined): StopServing =>
    item === undefined
      ? { kind: "unknown" }
      : stopServing({
          projectStatus: item.status,
          services: item.services?.statuses,
          routes: (item.addresses ?? []).filter(({ state }) => state === "live"),
        });
  const production =
    "stop" in flow.production
      ? {
          ...flow.production,
          stop: asRead(flow.production.stop, deploymentOf(flow.production.stop.id)),
        }
      : flow.production;
  const prodStop = "stop" in production ? production.stop : undefined;
  const prodItem = prodStop === undefined ? undefined : itemOf(prodStop.id);
  const prodServing = underDeploy(
    servingOf(prodItem),
    production.kind === "releasing" || production.kind === "deploying",
  );
  const stages = flow.stages.map((stop) => ({
    name: nameOf(stop),
    stop: asRead(stop, deploymentOf(stop.id)),
    serving: underDeploy(servingOf(itemOf(stop.id)), stop.state === "deploying"),
    movedAway: movedAway(stop.id),
  }));
  const prodBuilding = prodStop === undefined ? undefined : buildingOf(deploymentOf(prodStop.id));
  const prodChip = drawnChip(
    productionChip({
      production,
      // A deploy is production's own only while the flow says one runs on it.
      building: production.kind === "deploying" ? prodBuilding : undefined,
      waiting: flow.main.notLive,
      waitingAtLeast: flow.main.notLiveAtLeast,
      changeCount: flow.main.releaseSummary?.changeCount,
      untold: input.untold ?? NO_UNTOLD,
      serving: prodServing,
      releases,
      releaseFailed: input.releaseFailed,
      beingMade: input.productionBeingMade === true,
      movedAway: prodStop !== undefined && movedAway(prodStop.id),
    }),
  );
  const factsOf = (
    stop: GroupFlowStop,
    name: string,
    serving: StopServing,
    item: PlatformItem | undefined,
    chip: ProductionChip | undefined,
    since: string | undefined,
  ): PlaceLineFacts => {
    const deployment = deploymentOf(stop.id);
    const addresses = item?.addresses;
    return {
      name,
      serving: serving.kind,
      down: serving.kind === "down" ? serving.services : [],
      since,
      chip,
      addressPending:
        addresses === undefined ? undefined : addresses.some(({ state }) => state === "pending"),
      building: buildingOf(deployment) !== undefined,
      versionRead: !awaitsVersion(deployment),
      version: awaitsVersion(deployment) ? undefined : stop.version?.label,
    };
  };
  const places: Record<string, PlaceLineFacts> = {};
  for (const { name, stop, serving, movedAway } of stages)
    places[stop.id] = factsOf(
      stop,
      name,
      serving,
      itemOf(stop.id),
      drawnChip(stageStopChip({ stop, serving, releases, movedAway })),
      // A Stage runs what its last deploy put there, since that deploy.
      deployActivatedAt(deploymentOf(stop.id)) ?? itemOf(stop.id)?.services?.deployedAt,
    );
  // Production runs a release since it went live (`releaseLiveAt`), whatever deploy it reused.
  if (prodStop !== undefined)
    places[prodStop.id] = factsOf(
      prodStop,
      nameOf(prodStop),
      prodServing,
      prodItem,
      prodChip,
      releaseLiveAt(input.ended ?? [], prodStop.served?.label),
    );
  return {
    releases,
    production: prodChip,
    stages: drawnChip(
      stageChip({ stages, beingCreated: flow.creatingStages.length > 0, releases }),
    ),
    rollsBackTo: prodChip?.rollsBackTo,
    places,
  };
}

/** The application's name and HQ's placement of each of its projects, once HQ's app is read. */
function placedProjects(read: ProjectionReads, orgId: string, appId: string) {
  const app = read.fact("hqApp", appId);
  if (app.kind !== "known") return undefined;
  return {
    appName: app.value.name,
    placements: new Map(
      placedInApplication(read, orgId, appId).map(({ projectId, placement }) => [
        projectId,
        placement,
      ]),
    ),
  };
}

/**
 * An application's flow (`groupFlow` of `applicationFlow`, its Mates aside), the Zerops project
 * each of its stops runs in, what the platform says of that project, and every place's line
 * (`applicationPlaceFacts`): what `placeLine` answers and the places tag (`projectSites`) reads.
 */
export function applicationPlaceRead(read: ProjectionReads, key: ApplicationFlowKey) {
  const orgId = key.organization.organizationId;
  const { appId, hqAddress, viewer } = key;
  const input = read.derived(applicationFlow, key);
  const placed = placedProjects(read, orgId, appId);
  const stops = new Map(input.stops.map((stop) => [stop.id, stop]));
  const projectOf = (stopId: string) => {
    const stop = stops.get(stopId);
    return stop === undefined ? undefined : stopProjectId(stop);
  };
  const itemOf = (stopId: string) => {
    const projectId = projectOf(stopId);
    return projectId === undefined ? undefined : platformItemOf(read, orgId, projectId);
  };
  const flow = groupFlow({ ...input, groupId: appId, mates: [], pending: [] });
  const putLive = placeCreations(knownStructure(read, appId), "production").at(-1)?.operation;
  const line = applicationPlaceFacts({
    flow,
    itemOf,
    nameOf: (stop) => {
      const projectId = projectOf(stop.id);
      const project = projectId === undefined ? undefined : read.fact("project", projectId);
      if (projectId === undefined || project?.kind !== "known") return stop.name;
      const placement = placed?.placements.get(projectId);
      const own =
        (placement?.mate == null ? undefined : placement.name?.trim()) || project.value.name;
      return nameUnderApp(own, placement === undefined ? undefined : placed?.appName) || stop.name;
    },
    deploymentOf: (stopId) => stops.get(stopId)?.deployment,
    releases: read.derived(projectFlow, { orgId, appId, hqAddress, viewer }),
    releaseFailed: read.derived(releaseOfProject, { orgId, appId }).failed !== null,
    productionBeingMade: hqOperationOf(putLive, "put_live").kind === "going",
    untold: input.release.untold,
    ended: read.derived(releasesEnded, { orgId, appId, viewer }),
    movedAway: (stopId) => stops.get(stopId)?.row?.elsewhereSince !== undefined,
  });
  // A Zerops Stage's own source and rule, as HQ carries them on its environment.
  const stageOf = (stopId: string) => stops.get(stopId)?.row?.stage;
  return { flow, projectOf, itemOf, line, stageOf };
}

/**
 * `place.state`, `place.line` · the application's flow, the platform's projects, services and
 * addresses, HQ's releases · every place of the application and its line (`applicationPlaceFacts`).
 */
export function placeLineOf(read: ProjectionReads, key: ApplicationFlowKey): PlaceLineRead {
  return applicationPlaceRead(read, key).line;
}
