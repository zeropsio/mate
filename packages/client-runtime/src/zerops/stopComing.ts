/**
 * A stage or a production coming up, step by step, and the first deploy it waits for — the one
 * rule every surface says it by: the left menu's project heading ("Stage coming up · building the
 * app"), the projects page's stage line, a phone's.
 *
 * What it says is what the platform and HQ show, never a step that is not under way. Run 4
 * (2026-10-02) caught two that were not: the import's own no-code deploy of the app read "building
 * the app", and a stage whose services stood ready read "turning its address on" for 4.6 min while
 * its first deploy had not run. The platform turns a stage's address on only after its first
 * build, so the address step comes only after a deploy ran; before one, the stage waits for its
 * first deploy.
 *
 * HQ deploys `main` to a stage itself, as jobs (`HqEnvironment.jobs`): queued, submitting,
 * building, then live, failed by the build, refused by HQ — nothing is tried twice — or skipped.
 * "On its way" is said only while HQ has a job of it in flight; a job always ends, so a first
 * deploy that never comes reads "Nothing deployed yet" again, never on its way for ever. What holds
 * it, the line says, as main said its runner did: HQ holds no deploy key that works for the stage.
 *
 * Whether it is coming up at all is its owners' word, never its age: its own import while the
 * platform says something of it is being made (a project CREATING, a service NEW or CREATING), and
 * past that while HQ is still bringing it up (`HqEnvironment.birth`: the rollout its attach
 * asked for, not ended). Address progress separately requires an address not serving yet in
 * `applicationPlaces`. A missing address or an HTTP port alone promises no publication.
 *
 * Pure: no network, no clock of its own, no platform globals (rule R1).
 *
 * @module stopComing
 */
import {
  platformTone,
  serviceStands,
  serviceStatusIn,
  type BareServiceWord,
  type ProjectStatus,
  type ServiceStatus,
} from "./platformStatus.ts";
import type { EnvironmentBirth } from "@t3tools/shared/hqDeploys";

import { deployFollowText } from "./hq/deployAnswer.ts";
import { deployStand, deployWhy } from "./hq/deployEnd.ts";
import type { HqJob } from "./hq/environments.ts";

/** Where an environment coming up has got. */
export type ComingStep =
  | "project"
  | "database"
  /** The platform makes its runtime, and the import's own no-code deploy readies it. */
  | "app"
  | "build"
  /** Its services stand ready and nothing asked for a deploy yet. */
  | "awaiting-deploy"
  /** HQ has a deploy of it queued or under way. */
  | "deploy-on-its-way"
  /** HQ holds no deploy key that works for it, and deploys nothing until somebody mints one. */
  | "awaiting-key"
  | "address";

/** An environment coming up, or one that did not come up. */
export type StopComing =
  | { readonly kind: "coming"; readonly step: ComingStep }
  | { readonly kind: "failed"; readonly reason: string };

/** Where a stage's first deploy stands while it runs nothing. */
export type FirstDeploy =
  | { readonly kind: "setting-up"; readonly step: "project" | "database" | "app" }
  /** HQ has none in flight: nothing to promise. */
  | { readonly kind: "awaited" }
  /** HQ has a job of it queued, submitting or building. */
  | { readonly kind: "on-its-way" }
  /** HQ holds no deploy key that works for the stage: it deploys nothing until one is minted. */
  | { readonly kind: "held" }
  /**
   * Zerops ended a build of it HQ did not make failed with nothing running
   * (`Deployment.failedBuild`), or HQ says its build failed, or HQ refused it.
   */
  | { readonly kind: "failed"; readonly reason?: string | undefined }
  /** Following ended without an owner outcome, or its state is newer than this build: said so. */
  | { readonly kind: "unresolved"; readonly reason: string };

/** Whether HQ is still bringing an environment up: its birth told, and not ended. */
const beingBorn = (birth: EnvironmentBirth | null | undefined): boolean => birth?.ended === false;

const failing = (status: ServiceStatus) => platformTone(status) === "failed";

/** A first deploy that failed, with HQ's words for why where it has some. */
const failedFirst = (job: HqJob): FirstDeploy => {
  const reason = deployWhy(job);
  return { kind: "failed", ...(reason === undefined ? {} : { reason }) };
};

/**
 * Where a stage's first deploy stands by HQ's jobs of it: failed where a build of it failed, which
 * is final; held while HQ holds no deploy key that works for the stage; failed where HQ refused it,
 * for nothing is tried twice; on its way while a job is queued, submitting or building. A job says
 * where it stands, so no clock does.
 */
export function firstDeploy(input: {
  /** HQ's newest job of each of the stage's services (`EnvironmentRow.deploys`). */
  readonly deploys: ReadonlyArray<HqJob>;
  /** HQ holds no deploy key that works for the stage (`EnvironmentRow.keyGap`). */
  readonly keyGap: boolean;
}): FirstDeploy {
  const built = input.deploys.find((job) => deployStand(job) === "failed");
  if (built !== undefined) return failedFirst(built);
  if (input.keyGap) return { kind: "held" };
  const refused = input.deploys.find((job) => deployStand(job) === "refused");
  if (refused !== undefined) return failedFirst(refused);
  const unresolved = input.deploys.find((job) => deployStand(job) === "unknown");
  if (unresolved !== undefined)
    return { kind: "unresolved", reason: deployFollowText(unresolved)! };
  return input.deploys.some((job) => deployStand(job) === "moving")
    ? { kind: "on-its-way" }
    : { kind: "awaited" };
}

/**
 * Whether a stop has run a deploy, from its flow stop: a version is known, or it runs or fails
 * one; `false` where it is known to run nothing; `undefined` while that is not known — what runs
 * there unread, or a build of a version nothing names.
 */
export function stopDeployed(stop: {
  readonly state: "checking" | "empty" | "deploying" | "deployed" | "failed";
  readonly version: unknown;
}): boolean | undefined {
  if (stop.version !== undefined) return true;
  switch (stop.state) {
    case "empty":
      return false;
    case "deployed":
    case "failed":
      return true;
    default:
      return undefined;
  }
}

const coming = (step: ComingStep): StopComing => ({ kind: "coming", step });

const AWAITED: FirstDeploy = { kind: "awaited" };

/** A project the platform is still making; any other status but ACTIVE is no step of coming up. */
const MAKING_PROJECT = "CREATING";

/** A runtime the platform is still making: its container, then the import's no-code deploy. */
const MAKING_WORDS: ReadonlySet<BareServiceWord> = new Set(["NEW", "CREATING"]);
const making = (status: ServiceStatus): boolean => serviceStatusIn(status, MAKING_WORDS);

/**
 * Whether a stage or a production is coming up, and at which step, from what the platform says
 * of it: accepted and not listed yet, or its project still being made; then its services — a
 * database not running yet, its runtime being made, a build running; then a stage's first deploy
 * (`firstDeploy`); then, once a deploy ran, a public-address publication in progress. A runtime whose first build failed
 * did not come up.
 *
 * Production's first build is its first release: until one is pressed its runtime waits, which
 * is "nothing released yet", not a step of its coming up.
 */
export function stopComing(input: {
  readonly tier: "stage" | "production";
  /** Its creation was accepted and the listing does not hold its project yet. */
  readonly pending: boolean;
  readonly projectStatus: ProjectStatus | undefined;
  /** HQ bringing it up (`HqEnvironment.birth`); none where HQ did not, or nothing told yet. */
  readonly birth: EnvironmentBirth | null | undefined;
  /** Its services as the platform lists them; `undefined` while unread. */
  readonly services: ReadonlyArray<PlatformService> | undefined;
  /** A deploy runs on it (`deployBuilding`). */
  readonly building: boolean;
  /** It has run a deploy (`stopDeployed`); `undefined` while that is not known. */
  readonly deployed: boolean | undefined;
  /** Its public routes. */
  readonly routes: number;
  /** `applicationPlaces` holds an address of it not serving yet; `undefined` while unread. */
  readonly addressPending?: boolean | undefined;
  /** A stage's first deploy, while it runs nothing (`firstDeploy`); unknown is awaited. */
  readonly firstDeploy: FirstDeploy | undefined;
}): StopComing | undefined {
  if (input.pending) return coming("project");
  if (input.projectStatus === MAKING_PROJECT) return coming("project");
  // Stopped, being deleted, or a status nobody named: not a step of its coming up.
  if (input.projectStatus !== undefined && input.projectStatus !== "ACTIVE") return undefined;
  // Its services unread (a reload): nothing is said until they are, never "making the project".
  if (input.services === undefined) return undefined;
  const runtimes = input.services.filter((service) => service.runtime);
  const others = input.services.filter((service) => !service.runtime);
  const running = (status: ServiceStatus) => serviceStands(status) === "running";
  // The platform turns a stage's address on only after its first build: one serving has run a
  // deploy, read or not (a reload, a refused process demand). A deploy over it — a redeploy, a
  // release, its runtime UPGRADING — is that deploy's to say, never the place coming up again.
  const deployed = input.deployed ?? (input.routes > 0 ? true : undefined);
  if (deployed === true && input.routes > 0) return undefined;
  // Imports and address publications each have their own evidence of work in progress.
  const turningOn = addressComing({
    addresses: input.routes,
    pending: input.addressPending,
  });
  if (!beingBorn(input.birth)) {
    if (others.some(({ status }) => making(status))) return coming("database");
    if (runtimes.some(({ status }) => making(status))) return coming("app");
    // A completed birth can still have a publication in progress.
    const up = input.services.every(({ status }) => running(status));
    return input.tier === "stage" && deployed === true && up && turningOn
      ? coming("address")
      : undefined;
  }
  const brokenOther = others.find(({ status }) => failing(status));
  if (brokenOther !== undefined && deployed !== true) {
    return { kind: "failed", reason: `the ${brokenOther.hostname} didn’t start` };
  }
  if (others.some(({ status }) => !running(status) && !failing(status))) {
    return coming("database");
  }
  const broken = runtimes.find(({ status }) => failing(status));
  if (broken !== undefined) {
    return deployed === true
      ? undefined
      : { kind: "failed", reason: `the ${broken.hostname}’s build failed` };
  }
  if (input.building) return coming("build");
  // The import's own deploy carries no code: the app being added, never a build — and a stage
  // listing no runtime yet is still having it added (run 5: "awaits the runner" at +696 s, while
  // the import ran until +710 s).
  if (runtimes.length === 0 && deployed !== true) return coming("app");
  if (runtimes.some(({ status }) => making(status))) return coming("app");
  if (deployed !== true) {
    if (input.tier === "production") return undefined;
    // What runs there not known yet: the neutral wait, never a claim about its deploy.
    const first = deployed === false ? (input.firstDeploy ?? { kind: "awaited" }) : AWAITED;
    switch (first.kind) {
      case "setting-up":
        return coming(first.step);
      case "awaited":
        return coming("awaiting-deploy");
      case "on-its-way":
        return coming("deploy-on-its-way");
      case "held":
        return coming("awaiting-key");
      case "failed":
        return { kind: "failed", reason: "its first deploy failed" };
      case "unresolved":
        return undefined;
    }
  }
  if (runtimes.some(({ status }) => !running(status))) return coming("build");
  return turningOn ? coming("address") : undefined;
}

/** Address progress requires an address not serving yet in `applicationPlaces`. */
export function addressComing(input: {
  readonly addresses: number;
  /** A routing not serving yet, or a subdomain on awaiting its routing; never an open port. */
  readonly pending: boolean | undefined;
}): boolean {
  return input.pending === true && input.addresses === 0;
}

/** One service of an environment, as the platform lists it (`summarizeEnvironmentServices`). */
export interface PlatformService {
  readonly hostname: string;
  readonly status: ServiceStatus;
  readonly runtime: boolean;
}

/**
 * Where an environment's own import has got, from what the platform says of it alone — the
 * coming-up steps that come before any word about its first deploy, in {@link stopComing}'s order:
 * its project being made (CREATING), a database not running yet, its app being added (none listed
 * yet, or being made). `undefined` once the import is done, where something failed, its project
 * is stopped or being deleted, or its services are unread under an active project (a reload). Past
 * what the platform says it is making, only while HQ is still bringing it up. A surface that cannot read the platform's steps still keeps their order by it:
 * the projects page's cell says nothing of a first deploy, or of the runner, before this is done.
 */
export function stopImport(input: {
  readonly projectStatus: ProjectStatus | undefined;
  /** HQ bringing it up (`HqEnvironment.birth`); none where HQ did not, or nothing told yet. */
  readonly birth: EnvironmentBirth | null | undefined;
  /** Its services as the platform lists them; `undefined` while unread. */
  readonly services: ReadonlyArray<PlatformService> | undefined;
}): "project" | "database" | "app" | undefined {
  if (input.projectStatus === MAKING_PROJECT) return "project";
  if (input.projectStatus !== undefined && input.projectStatus !== "ACTIVE") return undefined;
  if (input.services === undefined) return undefined;
  if (input.services.some(({ status }) => failing(status))) return undefined;
  const runtimes = input.services.filter((service) => service.runtime);
  if (!beingBorn(input.birth)) {
    if (input.services.some((service) => !service.runtime && making(service.status))) {
      return "database";
    }
    return runtimes.some(({ status }) => making(status)) ? "app" : undefined;
  }
  if (
    input.services.some(
      (service) => !service.runtime && serviceStands(service.status) !== "running",
    )
  ) {
    return "database";
  }
  if (runtimes.length === 0 || runtimes.some(({ status }) => making(status))) return "app";
  return undefined;
}

/** A listed stop as its flow and the platform's listing of its project hold it. */
export interface ListedStop {
  /** Its flow stop (`GroupFlowStop`): what it runs, and its first deploy. */
  readonly stop: {
    readonly state: "checking" | "empty" | "deploying" | "deployed" | "failed";
    readonly version: unknown;
    readonly firstDeploy?: FirstDeploy | undefined;
    /** HQ bringing it up (`HqEnvironment.birth`). */
    readonly birth?: EnvironmentBirth | null | undefined;
  };
  readonly projectStatus: ProjectStatus | undefined;
  readonly services: Parameters<typeof stopComing>[0]["services"];
  /** A deploy runs on it (`deployBuilding`). */
  readonly building: boolean;
  readonly routes: number;
  /** `applicationPlaces` holds an address of it not serving yet; `undefined` while unread. */
  readonly addressPending?: boolean | undefined;
}

/** Where a listed stage or production coming up has got — the one reading every surface makes. */
export function listedStopComing(
  tier: "stage" | "production",
  listed: ListedStop,
): StopComing | undefined {
  return stopComing({
    tier,
    pending: false,
    projectStatus: listed.projectStatus,
    birth: listed.stop.birth,
    services: listed.services,
    building: listed.building,
    deployed: stopDeployed(listed.stop),
    routes: listed.routes,
    addressPending: listed.addressPending,
    firstDeploy: listed.stop.firstDeploy,
  });
}

/**
 * Whether a listed stop serves: a deploy ran there and it has a public address. Only that lands
 * a stage "up" — never a coming-up window running out.
 */
export function stopServes(listed: Pick<ListedStop, "stop" | "routes">): boolean {
  return stopDeployed(listed.stop) === true && listed.routes > 0;
}

const STEP_WORDS: Record<Exclude<ComingStep, "awaiting-key">, string> = {
  project: "making the project",
  database: "adding the database",
  app: "adding the app",
  build: "building the app",
  "awaiting-deploy": "awaiting a first deploy",
  "deploy-on-its-way": "first deploy on its way",
  address: "turning its address on",
};

/** What a stage HQ holds for a deploy key says of itself: nothing comes up until one is minted. */
const awaitsKey = (subject: string) => `${subject} awaits a deploy key`;

/**
 * The line an environment coming up says, about `subject` ("Stage", a stage's own name,
 * "Production"): "Stage coming up · building the app", or — held, so nothing comes up until
 * somebody mints a key — its own fact, "Stage awaits a deploy key" (630d8f1bb's rule for main's
 * runner). Each fits the menu’s narrowest line, 241 px of words.
 */
export function comingLine(
  subject: string,
  coming: Extract<StopComing, { readonly kind: "coming" }>,
): { readonly fact: string; readonly rest: string | undefined } {
  return coming.step === "awaiting-key"
    ? { fact: awaitsKey(subject), rest: undefined }
    : { fact: `${subject} coming up`, rest: STEP_WORDS[coming.step] };
}

/**
 * The tone a stage's first deploy line wears beside its dot: busy while on its way or being set up,
 * failed where it failed, off while it waits.
 */
export function firstDeployTone(first: FirstDeploy | undefined): "busy" | "failed" | "off" {
  switch (first?.kind) {
    case "on-its-way":
    case "setting-up":
      return "busy";
    case "failed":
      return "failed";
    default:
      return "off";
  }
}

/** A stage's line while its creation, or its own import, is under way: its sheet's step's words. */
export const STAGE_SETTING_UP = "Being created";

/** Why nothing is offered on a project HQ deletes: the same words on its Stage and its release. */
export const PROJECT_BEING_DELETED = "The project is being deleted.";

/** How many steps a Stage's creation says it has: its project, its services, main deployed, its address. */
export const STAGE_MADE_STEPS = 4;

/** Which of those steps each coming-up step is, counted from 0. */
const MADE_STEP_AT: Record<ComingStep, number> = {
  project: 0,
  database: 1,
  app: 1,
  build: 2,
  "awaiting-deploy": 2,
  "deploy-on-its-way": 2,
  "awaiting-key": 2,
  address: 3,
};

/** A Stage being made, as HQ's evidence tells how far: its words and its step of four. */
export interface StageMade {
  readonly step: string | undefined;
  /** Its step, from 0, of `STAGE_MADE_STEPS`; `undefined` until HQ says one. */
  readonly at: number | undefined;
}

/** Its step of four, alone, where a row has no room for its words ("2 of 4"). */
export function stageMadeCount(made: StageMade): string | undefined {
  return made.at === undefined ? undefined : `${made.at + 1} of ${STAGE_MADE_STEPS}`;
}

/** How far a Stage being made has got, said the same on every surface: "2 of 4 · adding the app". */
export function stageMadeSaid(made: StageMade): string | undefined {
  if (made.at === undefined) return made.step;
  const of = stageMadeCount(made);
  return made.step === undefined ? of : `${of} · ${made.step}`;
}

function madeAt(step: Exclude<ComingStep, "awaiting-key">): StageMade {
  return { step: STEP_WORDS[step], at: MADE_STEP_AT[step] };
}

/**
 * Whether a Stage is still being made, and how far it has got: HQ still bringing it up (its birth
 * not ended), or its own import still running. One state from the press until it runs: never what
 * a running Stage says (what it runs, the changes waiting on it, its deploys), never a key it
 * awaits while HQ is still keeping one, never "Checking what runs". `step` is how far, in the
 * coming-up words ("adding the app"), where its evidence says; `undefined` where it is made.
 */
export function stageBeingMade(stop: {
  /** HQ bringing it up (`EnvironmentRow.birth`). */
  readonly birth?: EnvironmentBirth | null | undefined;
  /** Where its first deploy stands while it runs nothing (`GroupFlowStop.firstDeploy`). */
  readonly firstDeploy?: FirstDeploy | undefined;
  /** A deploy builds on it now. */
  readonly deploying: boolean;
  /** Something runs there. */
  readonly deployed: boolean;
}): StageMade | undefined {
  const first = stop.firstDeploy;
  if (first?.kind === "setting-up") return madeAt(first.step);
  // A failure says itself, on every surface: it is no step of being made.
  if (first?.kind === "failed" || first?.kind === "unresolved") return undefined;
  // Its first deploy, after HQ ended bringing it up, is still its making: never the running
  // grammar ("building main") while nothing runs there yet (the after-walk of 12-20).
  if (!beingBorn(stop.birth))
    return !stop.deployed && (stop.deploying || first?.kind === "on-its-way")
      ? madeAt("build")
      : undefined;
  if (stop.deploying) return madeAt("build");
  if (stop.deployed) return madeAt("address");
  return first === undefined ? { step: undefined, at: undefined } : madeAt("deploy-on-its-way");
}

/** A stage whose first deploy failed: its build, as Zerops or HQ ended it, or HQ refusing it. */
const FIRST_DEPLOY_FAILED = "First deploy failed";

/** A stage's first deploy on its way, where its line would say nothing is deployed. */
const FIRST_DEPLOY_ON_ITS_WAY = "First deploy on its way";

/** A stage's first deploy held: HQ holds no deploy key that works for it — the menu's words. */
const FIRST_DEPLOY_AWAITS_KEY = awaitsKey("Stage");

/**
 * What a stage that runs nothing says of its first deploy, where its line says what it runs:
 * `undefined` while nothing asked for one — the line's own "Nothing deployed yet" stands.
 */
export function firstDeployLine(first: FirstDeploy | undefined): string | undefined {
  switch (first?.kind) {
    case "on-its-way":
      return FIRST_DEPLOY_ON_ITS_WAY;
    case "held":
      return FIRST_DEPLOY_AWAITS_KEY;
    case "failed":
      return FIRST_DEPLOY_FAILED;
    case "unresolved":
      return first.reason;
    case "setting-up":
      return STAGE_SETTING_UP;
    default:
      return undefined;
  }
}
