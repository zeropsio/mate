import {
  PRODUCTION_FAILED,
  failedProductionRelease,
  productionStanding,
} from "@t3tools/client-runtime/zerops/work/placeLine";
import type { GitDelivery } from "@t3tools/client-runtime/zerops";
/**
 * A project's production and its stages as two chips on its heading — one
 * for production, one for the stage or stages.
 *
 * What a person needs of them, by moment: always, at a glance, that there is
 * one; when one is in trouble, at once and loudest, even with the project
 * folded; when they act, what it runs, its links, what waits, what failed and
 * where to look. So a chip is its word alone, and the whole of it turns when
 * something is wrong — amber while the last release or deploy did not go
 * through and the old one still serves, red while it is down (S3), hollow
 * while it is stopped on purpose (the owner, 2026-09-29: "the whole tag
 * should get like reddish when something is wrong.. so you'd have two badges
 * one for prod, one for stage(s)"). The rest — the version, what went
 * wrong, the fix to ask a Mate for (S6), the addresses — stands on the
 * project's Overview and its Places.
 *
 * Every fact comes from what the menu already reads — `groupFlow`'s stops, the
 * platform's services, HQ's releases — and a chip is drawn only once what
 * decides it is read: until then it is unknown, and the menu draws — where only
 * HQ's releases answer is missing — what the platform alone says; else nothing.
 *
 * Pure: no React, no clock, no store.
 */
import type {
  GroupFlowProduction,
  ReleaseFailure,
  GroupFlowStop,
} from "@t3tools/client-runtime/zerops";
import {
  cannotTellWhatRuns,
  changesCountWords,
} from "@t3tools/client-runtime/zerops/projectAttention";

import { deployBuilding, type Deployment } from "@t3tools/client-runtime/zerops/flow";
import type { Shown } from "@t3tools/client-runtime/zerops/knowledge";

import type { FixProblem } from "~/zerops/fixRequest";

/** How a stop stands on the platform, by what serves it. */
export type StopServing =
  /** Nothing on the platform says it does not serve. */
  | { readonly kind: "serving" }
  /** Somebody stopped it: the project, or every service that serves it. */
  | { readonly kind: "stopped" }
  /** The platform marks these serving services failed: nothing is served through them. */
  | { readonly kind: "down"; readonly services: ReadonlyArray<string> }
  /** Not read, or in a state that says neither. */
  | { readonly kind: "unknown" };

const SERVICE_STATUS_PREFIX = "SERVICE_";

const statusWord = (status: string) =>
  status.startsWith(SERVICE_STATUS_PREFIX) ? status.slice(SERVICE_STATUS_PREFIX.length) : status;

/**
 * How a stop stands, read off what serves it: the runtimes behind its public
 * routes, or every runtime where no route is public. A database whose upgrade
 * failed, or a worker no route reaches, takes no page down; a serving runtime
 * with FAIL in its status does, whatever the platform calls it next (as
 * `serviceStatusTone` reads it). Stopped is the project stopped, or every
 * serving runtime stopped — one stopped beside another that serves still
 * serves.
 */
export function stopServing(input: {
  readonly projectStatus: string | undefined;
  /** Its services as the platform lists them (`summarizeEnvironmentServices`). */
  readonly services:
    | ReadonlyArray<{
        readonly hostname: string;
        readonly status: string;
        readonly runtime: boolean;
      }>
    | undefined;
  /** Its public routes, each by the service it reaches. */
  readonly routes: ReadonlyArray<{ readonly service: string }>;
}): StopServing {
  if (input.projectStatus === "STOPPED") return { kind: "stopped" };
  if (input.projectStatus !== undefined && input.projectStatus !== "ACTIVE") {
    return { kind: "unknown" };
  }
  if (input.services === undefined) return { kind: "unknown" };
  const runtimes = input.services.filter((service) => service.runtime);
  const routed = new Set(input.routes.map((route) => route.service));
  const behindRoutes = runtimes.filter((service) => routed.has(service.hostname));
  const serving = behindRoutes.length > 0 ? behindRoutes : runtimes;
  if (serving.length === 0) return { kind: "serving" };
  const failed = serving
    .filter((service) => /FAIL/u.test(service.status))
    .map((service) => service.hostname);
  if (failed.length > 0) return { kind: "down", services: failed };
  return serving.every((service) => statusWord(service.status) === "STOPPED")
    ? { kind: "stopped" }
    : { kind: "serving" };
}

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
  | "unverified";

/** What a chip says: its stops, their state and the facts that state names. */
export interface ProductionChip {
  readonly git?: GitDelivery;
  readonly label: ChipLabel;
  readonly state: ChipState;
  readonly readLine?: string;
  /** What serves now: a release's tag, a hand-made name, a stage's branch. */
  readonly version?: string;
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
  readonly stages?: ReadonlyArray<{ readonly name: string; readonly state: ChipState }>;
}

export type ChipView =
  | { readonly kind: "none" }
  /**
   * Not all of it read. `partial` is what the platform alone says while HQ has not answered the
   * releases.
   */
  | { readonly kind: "unknown"; readonly partial?: ProductionChip }
  | { readonly kind: "chip"; readonly chip: ProductionChip };

/**
 * What HQ said of the application's releases: answered (with the failed release it read), or not
 * yet — its flow not read, or not answered.
 */
export type ReleasesAnswer =
  | {
      readonly kind: "answered";
      readonly failure: ReleaseFailure | undefined;
      /** HQ's roll backs, by the tag each made: the release it rolls production back to. */
      readonly rollbacks?: ReadonlyMap<string, string> | undefined;
    }
  | { readonly kind: "waiting" };

/** HQ's roll backs among a flow's releases, by the tag each made (`ReleasesAnswer.rollbacks`). */
export function rollbacksOf(
  releases: ReadonlyArray<{ readonly tag: string; readonly rollbackOf?: string | undefined }>,
): ReadonlyMap<string, string> {
  return new Map(
    releases.flatMap(({ tag, rollbackOf }) =>
      rollbackOf === undefined ? [] : [[tag, rollbackOf] as const],
    ),
  );
}

/** What is on its way, as the chip says it: a roll back by what it goes back to. */
function onItsWayWords(chip: ProductionChip): string | undefined {
  if (chip.next === undefined) return undefined;
  return productionStanding({ inFlight: chip.next, rollsBackTo: chip.rollsBackTo }).text;
}

const lowerFirst = (words: string) => `${words.charAt(0).toLowerCase()}${words.slice(1)}`;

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
    readonly version?: string | undefined;
    readonly next?: string | undefined;
    readonly rollsBackTo?: string | undefined;
    readonly waiting?: number | undefined;
    readonly waitingAtLeast?: boolean;
    readonly changeCount?: number | undefined;
    readonly untold?: ReadonlyArray<string>;
  } = {},
): ChipView {
  return chipView({
    label,
    state,
    ...(facts.readLine === undefined ? {} : { readLine: facts.readLine }),
    ...(facts.version === undefined ? {} : { version: facts.version }),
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
  });
}

/**
 * Production's chip, worst first: being set up; down or stopped, from the
 * platform alone and at once — with a release on its way, or changes
 * waiting, beside it, since those are true as well; unknown while what runs
 * or how its services stand is unread, and while HQ's releases answer is, where it
 * is coming — with what the platform alone says as its `partial`; a release
 * on its way; a release that failed (amber: the old one still serves);
 * nothing released yet; changes waiting (nothing is wrong); healthy. No chip
 * where the project has no production.
 */
export function productionChip(input: {
  readonly production: GroupFlowProduction;
  /** A deploy running on production: what served before it, and what it builds. */
  readonly building:
    | { readonly from: string | undefined; readonly to: string | undefined }
    | undefined;
  /** Changes merged and not live (`GroupFlowMain.notLive`). */
  readonly waiting: number;
  /** Whether that is only how many at least (`GroupFlowMain.notLiveAtLeast`). */
  readonly waitingAtLeast: boolean;
  readonly changeCount?: number | undefined;
  /** Production's services whose commit cannot be told (`ZeropsReleaseOffer.untold`). */
  readonly untold: ReadonlyArray<string>;
  readonly serving: StopServing;
  readonly releases: ReleasesAnswer;
}): ChipView {
  const { production } = input;
  if (production.kind === "creating") return chipOf("prod", "creating");
  // A production deployed outside Mate has no state anyone here read: no chip says one.
  if (production.kind === "absent" || production.kind === "unread" || production.kind === "outside")
    return NONE;
  if (production.stop.git !== undefined)
    return { kind: "chip", chip: gitChip("prod", production.stop.git) };
  const served =
    input.building === undefined ? production.stop.version?.label : input.building.from;
  const waiting = input.waiting > 0 ? input.waiting : undefined;
  const { serving, waitingAtLeast, untold, changeCount } = input;
  const rollsBack = (next: string | undefined) =>
    next === undefined || input.releases.kind !== "answered"
      ? undefined
      : input.releases.rollbacks?.get(next);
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
  if (
    serving.kind === "unknown" &&
    !(production.kind === "checking" && production.stop.readFailed === true)
  )
    return UNKNOWN;
  if (production.kind === "checking")
    return chipOf("prod", "unverified", { readLine: production.line });
  const failed =
    (input.releases.kind === "answered" && input.releases.failure !== undefined) ||
    production.kind === "deploy-failed";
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
    if (failed) return chipOf("prod", "failed", { version: served, untold });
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
 * A deploy running on a stop, as the platform pushed it: what served before it
 * (`undefined` where nothing did, or nothing says) and what it builds.
 */
export function buildingOf(
  deployment: Shown<Deployment> | undefined,
): { readonly from: string | undefined; readonly to: string | undefined } | undefined {
  const building = deployBuilding(deployment);
  if (building === undefined) return undefined;
  const { previous, version } = building;
  return {
    from: previous?.kind === "running" ? previous.version.label : undefined,
    to: version.label,
  };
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
}

/**
 * One stage, as a chip of its own would say it — what the stages' chip is
 * made of, and what the jump box says of each: down or stopped at once, from the
 * platform; unknown while its last deploy or how it serves is unread; then
 * where its last deploy stands.
 */
export function stageStopChip(input: {
  readonly stop: GroupFlowStop;
  readonly serving: StopServing;
  readonly releases: ReleasesAnswer;
}): ChipView {
  const { stop, serving } = input;
  if (stop.git !== undefined) return { kind: "chip", chip: gitChip("stage", stop.git) };
  const version = stageVersion(stop);
  if (serving.kind === "down") return chipOf("stage", "down", { version });
  if (serving.kind === "stopped") return chipOf("stage", "stopped", { version });
  if (serving.kind === "unknown" && stop.readFailed !== true) return UNKNOWN;
  if (stop.state === "checking")
    return chipOf("stage", "unverified", { readLine: stop.readLine ?? "Checking what runs here…" });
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
 * Several stages as one chip, in the worst state any of them is in: down,
 * then a failed deploy, then one deploying. Stopped or empty only where every
 * one is; one stopped beside another that serves is nothing wrong.
 */
function severalStages(
  stages: ReadonlyArray<{ readonly name: string; readonly chip: ProductionChip }>,
): ProductionChip {
  const states = stages.map(({ chip }) => chip.state);
  const state: ChipState = states.includes("down")
    ? "down"
    : states.includes("unverified")
      ? "unverified"
      : states.includes("failed")
        ? "failed"
        : states.includes("releasing")
          ? "releasing"
          : states.every((each) => each === "stopped")
            ? "stopped"
            : states.every((each) => each === "empty")
              ? "empty"
              : "ok";
  return {
    label: "stage",
    state,
    stages: stages.map(({ name, chip }) => ({ name, state: chip.state })),
  };
}

/**
 * The stages' one chip: a stage as it stands (`stageStopChip`); several in
 * the worst state of any of them, each named (`severalStages`) — red at once
 * where one is down, whatever of the others is still unread; being set up
 * where the first is on its way; no chip where the project has none.
 */
export function stageChip(input: {
  readonly stages: ReadonlyArray<StageInput>;
  /** A stage is being created that the listing does not hold yet. */
  readonly beingCreated: boolean;
  readonly releases: ReleasesAnswer;
}): ChipView {
  const views = input.stages.map((stage) => ({
    name: stage.name,
    view: stageStopChip({ stop: stage.stop, serving: stage.serving, releases: input.releases }),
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

/** Both chips a project's heading wears, each only where the project has it. */
export function projectChips(input: {
  readonly production: GroupFlowProduction;
  readonly building:
    | { readonly from: string | undefined; readonly to: string | undefined }
    | undefined;
  /** Changes merged and not live (`GroupFlowMain.notLive`). */
  readonly waiting: number;
  /** Whether that is only how many at least (`GroupFlowMain.notLiveAtLeast`). */
  readonly waitingAtLeast: boolean;
  readonly changeCount?: number | undefined;
  /** Production's services whose commit cannot be told (`ZeropsReleaseOffer.untold`). */
  readonly untold: ReadonlyArray<string>;
  /** How production serves. */
  readonly serving: StopServing;
  readonly stages: ReadonlyArray<StageInput>;
  readonly stagesBeingCreated: boolean;
  readonly releases: ReleasesAnswer;
}): { readonly prod: ChipView; readonly stage: ChipView } {
  return {
    prod: productionChip(input),
    stage: stageChip({
      stages: input.stages,
      beingCreated: input.stagesBeingCreated,
      releases: input.releases,
    }),
  };
}

/** The chip a menu draws: the one read, or — while unknown — what the platform alone says. */
export function drawnChip(view: ChipView): ProductionChip | undefined {
  if (view.kind === "chip") return view.chip;
  return view.kind === "unknown" ? view.partial : undefined;
}

/** A stop's dot on its tag and in the jump box: a colour for a state, hollow for a stop on purpose, a spinner while moving. */
export type ChipDot = "ok" | "attention" | "failed" | "off" | "hollow" | "spinner";

/**
 * The chip's whole ground and ink: neutral while nothing is wrong or nothing
 * is known, amber while the last release or deploy did not go through and
 * the old one still serves, red while it is down (S3) — and hollow while it
 * is stopped on purpose, which is off rather than wrong.
 */
type ChipTone = "neutral" | "off" | "dash" | "amber" | "red";

/** The chip as it is drawn: its word and its tone. */
interface ChipFace {
  readonly tone: ChipTone;
  /** The one word on it. */
  readonly label: ChipLabel;
  /** The whole state in a sentence: its accessible name. */
  readonly words: string;
}

const TONE: Record<ChipState, ChipTone> = {
  unverified: "neutral",
  ok: "neutral",
  waiting: "neutral",
  releasing: "neutral",
  creating: "neutral",
  empty: "dash",
  failed: "amber",
  down: "red",
  stopped: "off",
};

const TIER_WORD: Record<ChipLabel, string> = { prod: "Production", stage: "Stage" };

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
function stagePhrase({ name, state }: { readonly name: string; readonly state: ChipState }) {
  switch (state) {
    case "unverified":
      return `${name}: runtime not verified`;
    case "ok":
    case "waiting":
      return `${name} is healthy`;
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

/** Healthy, unless what a service runs cannot be told: then that, never healthy. */
function healthyWord(chip: ProductionChip): string {
  if (chip.untold === undefined) return "healthy";
  const words = cannotTellWhatRuns(chip.untold);
  return `${words.charAt(0).toLowerCase()}${words.slice(1)}`;
}

/** The whole state in a sentence, what the chip no longer draws included. */
function chipWords(chip: ProductionChip): string {
  if (chip.stages !== undefined && chip.stages.length > 1) {
    return `Stages: ${chip.stages.map(stagePhrase).join(", ")}`;
  }
  const tier = TIER_WORD[chip.label];
  const named = (rest: string) =>
    chip.version === undefined ? `${tier}, ${rest}` : `${tier} ${chip.version}, ${rest}`;
  switch (chip.state) {
    case "unverified":
      return named(chip.readLine ?? "runtime not verified");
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

/**
 * The pill as D draws it: whether the place serves. A release that did not go out leaves
 * production serving the one before it, so production's pill stays neutral and the amber is the
 * release's own, on the project's environment tag (`projectSitesStatus`); a stage's failed deploy
 * keeps its amber.
 */
export function chipFace(chip: ProductionChip): ChipFace {
  if (chip.git !== undefined)
    return {
      label: chip.label,
      tone:
        chip.git.standing === "refused" ||
        chip.git.standing === "partly" ||
        chip.git.standing === "unresolved"
          ? "amber"
          : "neutral",
      words: chip.git.line,
    };
  const tone = chip.label === "prod" && chip.state === "failed" ? "neutral" : TONE[chip.state];
  const words = chipWords(chip);
  return { tone, label: chip.label, words };
}

/** The words that join names: "app", "app and api", "app, api and web". */
function joined(names: ReadonlyArray<string>): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}

const MAIN_DOT: Record<ChipState, ChipDot> = {
  unverified: "off",
  ok: "ok",
  waiting: "ok",
  releasing: "spinner",
  failed: "attention",
  down: "failed",
  stopped: "hollow",
  creating: "spinner",
  empty: "off",
};

/** A stop's dot, by the state its chip says: on its tag and in the jump box. */
export function chipDot(chip: ProductionChip): ChipDot {
  if (chip.git !== undefined)
    return chip.git.standing === "pushing"
      ? "spinner"
      : chip.git.blocked || chip.git.standing === "partly" || chip.git.standing === "refused"
        ? "attention"
        : "off";
  // Serving what cannot be told is not known to be healthy.
  if (chip.untold !== undefined && (chip.state === "ok" || chip.state === "waiting")) return "off";
  return MAIN_DOT[chip.state];
}

/**
 * A place's state in one word — production's or a stage's — said the same on every surface that
 * states it: the overview's card, the project's page and its column, the project row's places tag. The live audit
 * (2026-10-28) read one running production as Running, Healthy and Deployed, and one empty one as
 * Not added, Not released yet and Nothing deployed yet. Short, so no column truncates it.
 */
export function placeStateWord(label: ChipLabel, state: ChipState): string {
  switch (state) {
    case "ok":
    case "waiting":
      return PLACE_RUNNING_WORD;
    case "unverified":
      return "Checking what runs…";
    case "releasing":
      return "Deploying…";
    case "failed":
      return label === "prod" ? PRODUCTION_FAILED : "Deploy failed";
    case "down":
      return "Down";
    case "stopped":
      return "Stopped";
    case "creating":
      return "Setting up…";
    case "empty":
      return label === "prod" ? "Not released yet" : "Not deployed yet";
  }
}

/** A place that runs what was deployed there, nothing wrong: the one word for it. */
export const PLACE_RUNNING_WORD = "Running";

/** A listed stop's dot, by where its last deploy stands. */
export const STOP_DOT: Record<GroupFlowStop["state"], ChipDot> = {
  deployed: "ok",
  deploying: "spinner",
  failed: "attention",
  empty: "off",
  checking: "off",
};

/**
 * What "Ask <your Mate> to fix it" writes into the Mate's composer (S6):
 * what failed, when, HQ's words, and the ask — for a release that
 * did not go through and for production down, both at once where both are
 * true; for a stage whose last deploy failed, or which is down, by its name.
 * Nothing to fix otherwise: a stop stopped on purpose is fine.
 */
export function fixProblemOf(input: {
  readonly chip: ProductionChip;
  readonly failure: ReleaseFailure | undefined;
  readonly down: ReadonlyArray<string>;
  /** A stage's name under the heading. */
  readonly name?: string | undefined;
  /** What the stop runs, where the chip's version says something else (a stage's branch). */
  readonly serving?: string | undefined;
}): FixProblem | undefined {
  const { chip } = input;
  const production = chip.label === "prod";
  const tier = production
    ? "Production"
    : input.name === undefined || input.name === "stage"
      ? "The stage"
      : `The ${input.name} stage`;
  const failure = production ? input.failure : undefined;
  const runs = production ? (input.serving ?? chip.version) : input.serving;
  if (chip.state === "down") {
    const which = input.down.length === 0 ? "its services" : joined(input.down);
    const last = production && runs !== undefined ? `${runs} was the last release. ` : "";
    if (failure !== undefined) {
      return {
        what: `${tier} is down: ${which} failed on the platform. ${productionStanding(failedProductionRelease(failure)).text}`,
        at: failure.at,
        error: failure.error,
        ask: `${last}Find out why, bring it back, and release again.`,
      };
    }
    return {
      what: `${tier} is down: ${which} failed on the platform`,
      at: undefined,
      error: undefined,
      ask: `${last}Find out why and bring it back.`,
    };
  }
  if (chip.state === "stopped") {
    if (failure === undefined) return undefined;
    return {
      what: productionStanding(failedProductionRelease(failure)).text,
      at: failure.at,
      error: failure.error,
      ask: "Production is stopped. Find out why, fix it, and release again.",
    };
  }
  if (chip.state !== "failed") return undefined;
  const serving = runs === undefined ? "" : `${runs} is still serving. `;
  if (!production) {
    return {
      what: `${tier}'s last deploy failed`,
      at: undefined,
      error: undefined,
      ask: `${serving}Find out why and fix it.`,
    };
  }
  if (failure === undefined) {
    return {
      what: "Production's last deploy failed",
      at: undefined,
      error: undefined,
      ask: `${serving}Find out why, fix it, and release again.`,
    };
  }
  return {
    what: productionStanding(failedProductionRelease(failure)).text,
    at: failure.at,
    error: failure.error,
    ask: `${serving}Find out why, fix it, and release again.`,
  };
}

/** Presentation mapping only: the shared standing remains the verdict. */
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
