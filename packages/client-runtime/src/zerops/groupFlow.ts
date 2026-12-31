/**
 * One project's flow, in the one order every surface draws it: Mates (with
 * their preview) → pull requests → `main` → production, a group stage as a
 * side branch of `main` (the owner, 2026-09-23).
 *
 * The projects page, the left menu and a Mate's conversation each drew a leg
 * of this from the same reads and came to different answers: for one project
 * the menu said production had "Nothing deployed yet" while the page said it
 * ran `055a7e8`. So what a stop runs and what `main` holds are decided here
 * once, and a surface only lays them out.
 *
 * ## What a stop runs
 *
 * Whether anything runs is the platform's pushed deployment (`stopDeployment`,
 * D6); the deploy half's version name (`environmentRowDisplay`) names it and colours
 * it only once the platform confirms that version runs — the precedence `stopView`
 * draws the menu with. An unread or failed runtime answer stands on every surface. The page read the name
 * alone, and a service's `appVersionName` can name a commit the platform does
 * not run: `fsadfdasfsa`'s production named `055a7e8`, the merge waiting for
 * its first release, while nothing was live there.
 *
 * ## Creations under way
 *
 * A Mate, a stage or a production the platform accepted and the listing does
 * not hold yet (the group tree's `pending`) is drawn from its birth: a Mate
 * after the listed ones, a production as being set up, and a stage beside the
 * listed stages. Once the listing holds the project, its listed member stands
 * in its place.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module groupFlow
 */

import type { ProjectStatus } from "./platformStatus.ts";
import type { PlaceDoor } from "./placeAddresses.ts";
import type { EnvironmentBirth } from "@t3tools/shared/hqDeploys";
import type { HqNavigationReleaseOffer } from "@t3tools/shared/hqStream";
import type { RoleProjectKind } from "@t3tools/shared/zeropsRoles";

import {
  CHECKING_WHAT_RUNS,
  type Deployment,
  NOTHING_DEPLOYED,
  runningTone,
  runningVersion,
  stopView,
  deploymentReadFailed,
} from "./flow/deployment.ts";
import type { GroupEnvironmentTier } from "./groupEnvironments.ts";
import type { ZeropsMateFace } from "./groups.ts";
import {
  type DeployedVersion,
  type EnvironmentRow,
  type GroupRowTone,
  NO_VERSION,
} from "./groupRows.ts";
import type { HqEnvironmentIdentity } from "@t3tools/shared/hqEnvironment";
import { UNREAD_ENVIRONMENT_LINE, type HqJob, type UnreadEnvironment } from "./hq/environments.ts";
import type { Shown } from "./knowledge/known.ts";
import type { StageLacks } from "./stageLacks.ts";
import { byNewest, type FlowPullRequest } from "./projectFlow.ts";
import { shortCommit } from "./versionName.ts";
import type { ReleaseGate } from "./release.ts";
import {
  firstDeploy,
  stageBeingMade,
  type StageMade,
  stopImport,
  type FirstDeploy,
  type PlatformService,
} from "./stopComing.ts";
import type { GitDelivery } from "./gitDelivery.ts";

/** One Mate of the project, as the flow's first column shows it. */
export interface GroupFlowMate {
  readonly projectId: string;
  readonly name: string;
  /** It has stopped and asks something — its face reads `needs`. */
  readonly waiting: boolean;
  /** Its last run stopped on an error: its face reads `needs` too, but it asks nothing. */
  readonly failed?: boolean;
  /** Somebody has spoken into its conversation (`ZeropsAgentActivity.subject` is present). */
  readonly talked: boolean;
  /** It works — a turn, or helpers it started: its changes ask for nothing until it rests. */
  readonly working?: boolean;
  /** Present while it is being created: where its birth has got to. */
  readonly coming?: GroupFlowComing;
}

/** A creation under way, drawn until the listing holds it. */
export interface GroupFlowComing {
  /** The face its person picked for a Mate, worn asleep while it comes up. */
  readonly face?: ZeropsMateFace | undefined;
  /** Its creation stopped before the platform took it: the words say so. */
  readonly failed?: boolean | undefined;
}

/** A creation under way in the group, as its birth knows it (`ZeropsGroupPendingMember`). */
export interface GroupFlowPending extends GroupFlowComing {
  readonly projectId: string;
  readonly kind: RoleProjectKind;
  /** What the person called the environment. */
  readonly name: string;
}

/** One group stage or the production, as the surfaces hold it. */
export interface GroupFlowStopInput {
  readonly projectStatus?: ProjectStatus | undefined;
  readonly services?: ReadonlyArray<PlatformService> | undefined;
  /** HQ's id of the environment, or the listed project's while HQ records none for it. */
  readonly id: string;
  readonly name: string;
  readonly tier: GroupEnvironmentTier;
  /** Its row, where HQ records the environment and its deploys (`canonicalEnvironmentRowInputsOf`). */
  readonly row:
    | (EnvironmentRow & Partial<Pick<HqEnvironmentIdentity, "id" | "target">>)
    | undefined;
  /** The platform's pushed answer (`ZeropsProjectFlowValue.deployments`); `undefined` unread. */
  readonly deployment: Shown<Deployment> | undefined;
  /**
   * Production's last release that landed, by HQ's Work answer, which the Release button says: it
   * names what runs while the platform's answer is on its way.
   */
  readonly landed?: string | undefined;
  /** Its place's doors, one per service, live or pending (`placeDoors`). */
  readonly addresses: ReadonlyArray<GroupFlowAddress>;
}

export interface GroupFlowInput {
  readonly groupId: string;
  /** In the group tree's order. */
  readonly mates: ReadonlyArray<GroupFlowMate>;
  /** Every open pull request of the project, code and recipe. */
  readonly pullRequests: ReadonlyArray<FlowPullRequest>;
  /** The ones that have landed. */
  readonly merged: ReadonlyArray<FlowPullRequest>;
  /** Every group stage and the production the project holds, declared or not. */
  readonly stops: ReadonlyArray<GroupFlowStopInput>;
  /** Stage destinations from the application's ladder, in HQ's order. */
  readonly mainStages?: ReadonlyArray<Pick<GroupFlowStopInput, "id">> | undefined;
  readonly release: {
    /** The flow's own gate (`ZeropsReleaseOffer.gate`). */
    readonly gate: ReleaseGate;
    /** The tag a release would take (`releaseOffer`). */
    readonly suggestion: string;
    /** How many changes are merged and not live (`releaseContentsSummary(...).total`). */
    readonly waiting: number;
    readonly summary?:
      | Pick<HqNavigationReleaseOffer["summary"], "total" | "atLeast" | "changeCount">
      | undefined;
    /** Whether that is only how many at least (`releaseContentsSummary(...).atLeast`). */
    readonly waitingAtLeast: boolean;
    /** Production's services whose commit cannot be told (`releaseReads`' `untold`). */
    readonly untold: ReadonlyArray<string>;
    /** The release tag on its way to production as its standing says. */
    readonly inFlight?: string | undefined;
  };
  /**
   * Whether any of the project's code repositories has a commit on `main`; `undefined` where it
   * was not read, as no caller reads it today. A merged code change proves it either way.
   */
  readonly mainHasCode: boolean | undefined;
  /** The commit `main` is at; `undefined` where it was not read. */
  readonly mainHead: string | undefined;
  /** Its creations under way the listing does not hold yet (the group tree's `pending`). */
  readonly pending: ReadonlyArray<GroupFlowPending>;
  /** Environments HQ sent that this build cannot read; none where nothing was unreadable. */
  readonly unread?: ReadonlyArray<UnreadEnvironment>;
  /**
   * Its production environment of the `outside` kind (`ZeropsProjectFlow.outside`): somebody said
   * its production is deployed outside Mate, answering at its place's doors (`applicationPlaces`).
   * HQ holds at most one production, so it stands only while there is no production here.
   */
  readonly outside?: { readonly addresses: ReadonlyArray<GroupFlowAddress> } | undefined;
}

export interface GroupFlowMain {
  /** Short; `undefined` where `main` was not read. */
  readonly head: string | undefined;
  /** `undefined` where nothing says either way. */
  readonly hasCode: boolean | undefined;
  /** Changes merged and not live. */
  readonly notLive: number;
  readonly releaseSummary?: GroupFlowInput["release"]["summary"];
  /** Whether that is only how many at least: HQ stopped counting. */
  readonly notLiveAtLeast: boolean;
}

/** Where one stop's last deploy stands. */
export type GroupFlowStopState = "checking" | "empty" | "deploying" | "deployed" | "failed";

export interface GroupFlowStop {
  readonly git?: GitDelivery;
  /** Its `GroupFlowStopInput.id`. */
  readonly id: string;
  readonly name: string;
  readonly state: GroupFlowStopState;
  /** What it runs or builds; `undefined` for nothing, or nothing known yet. */
  readonly version: DeployedVersion | undefined;
  /**
   * What it serves: its active version, also while a different one builds; `undefined` for
   * nothing, or nothing known yet. Every place's version reads this (`placeVersion`).
   */
  readonly served: DeployedVersion | undefined;
  /** The active deploy while a different one builds. */
  readonly activeWhileDeploying?: Extract<Deployment, { readonly kind: "running" }>;
  /** What feeds it — `main` for a stage, `release` for a production; `undefined` undeclared. */
  readonly source: string | undefined;
  /** Its place's doors, one per service, live or pending (`placeDoors`). */
  readonly addresses: ReadonlyArray<GroupFlowAddress>;
  /** The runtime answer while the flow names nothing, or while its read failed. */
  readonly readLine?: string;
  /** A runtime attempt ended without an answer, even if serving metadata is still unread. */
  readonly readFailed?: true;
  /** Another organization has its project now, so nothing here reads it. */
  readonly movedAway?: true;
  /**
   * A stage that runs nothing: its first deploy on its way, or failed (`stageFirstDeploy`).
   * `undefined` while HQ has none under way.
   */
  readonly firstDeploy?: Exclude<FirstDeploy, { readonly kind: "awaited" }> | undefined;
  /** HQ bringing it up (`EnvironmentRow.birth`), which says whether it is coming up. */
  readonly birth?: EnvironmentBirth | null;
  /**
   * A Stage still being made, and how far (`stageBeingMade`): every surface says that one state
   * until it runs. `undefined` for one that runs, failed, or is no Stage.
   */
  readonly beingMade?: StageMade;
  /**
   * The values a Stage waits for: said ahead of what runs there. `undefined` while a deploy runs,
   * it is still being made or its project is stopped, which are said first.
   */
  readonly lacks?: StageLacks;
}

export type GroupFlowProduction =
  | { readonly kind: "pushed"; readonly stop: GroupFlowStop; readonly line: string }
  /** No production: nothing is said of it, and nothing waits on it. */
  | { readonly kind: "absent" }
  /**
   * No production here: somebody said it is deployed outside Mate, so a merge
   * releases nothing and nothing waits for a release. A statement, never a deploy anyone here saw.
   */
  | {
      readonly kind: "outside";
      /** Its place's doors (`applicationPlaces`): the address somebody gave, where one was given. */
      readonly addresses: ReadonlyArray<GroupFlowAddress>;
    }
  /** HQ sent a production this build cannot read: it is there, and its standing is not told. */
  | { readonly kind: "unread"; readonly line: string }
  /** Its creation is under way and the listing does not hold it yet; nothing is offered. */
  | { readonly kind: "creating"; readonly line: string; readonly creation: GroupFlowPending }
  | {
      /** `deploying`: a deploy is running on it, whatever it ran before. */
      readonly kind: "checking" | "empty" | "deploying" | "live";
      readonly stop: GroupFlowStop;
      readonly line: string;
    }
  | {
      /**
       * The last deploy failed. `candidate` still carries what a release
       * would tag where one is offered (D28) — the failure does not hide the
       * new release that might clear it.
       */
      readonly kind: "deploy-failed";
      readonly stop: GroupFlowStop;
      readonly line: string;
      readonly candidate: { readonly tag: string; readonly waiting: number } | undefined;
    }
  | {
      /** A release is tagged and production does not run it yet; no second one is offered. */
      readonly kind: "releasing";
      readonly stop: GroupFlowStop;
      readonly line: string;
      readonly tag: string;
    }
  | {
      readonly kind: "ready-to-release";
      readonly stop: GroupFlowStop;
      readonly line: string;
      readonly candidate: { readonly tag: string; readonly waiting: number };
    };

export interface GroupFlow {
  readonly groupId: string;
  /** The listed Mates, then the ones being created (`coming`). */
  readonly mates: ReadonlyArray<GroupFlowMate>;
  /** Every open change, code and recipe, newest first. */
  readonly pullRequests: ReadonlyArray<{ readonly pull: FlowPullRequest }>;
  readonly main: GroupFlowMain;
  /** Zero or more (D16), in the order the project holds them. */
  readonly stages: ReadonlyArray<GroupFlowStop>;
  /** The Stage stops a merge feeds, when the application's ladder is available. */
  readonly mainStages?: ReadonlyArray<GroupFlowStop> | undefined;
  /** Stages being created that the listing does not hold yet, oldest first. */
  readonly creatingStages: ReadonlyArray<GroupFlowPending>;
  readonly production: GroupFlowProduction;
  /** The stages HQ sent that this build cannot read, by name; their place is there, unread. */
  readonly unreadStages: ReadonlyArray<string>;
}

/**
 * A production deployed outside Mate, as every surface names it: somebody said something else
 * deploys it. Never when, by what or from which branch — a merge, a tag, a pipeline of theirs —
 * and never that it was deployed or runs: nobody here knows.
 */
export const PRODUCTION_OUTSIDE_MATE = "Production outside Mate";
/** The same after the word Production, on a row that already names it. */
export const OUTSIDE_MATE = "Outside Mate";

/** Production's line while its creation is under way. */
export const PRODUCTION_SETTING_UP = "Setting up production…";
/** Production's line while a deploy runs on it. */
export const PRODUCTION_DEPLOYING = "Deploying…";
/** A stage's line while its creation is under way (`stopComing.ts`). */
export {
  PROJECT_BEING_DELETED,
  STAGE_MADE_STEPS,
  STAGE_SETTING_UP,
  stageMadeCount,
  stageMadeSaid,
} from "./stopComing.ts";

function stopOf(input: GroupFlowStopInput): GroupFlowStop {
  const stop = stopRead(input);
  return {
    ...stop,
    served: stop.state === "deploying" ? stop.activeWhileDeploying?.version : stop.version,
  };
}

function stopRead(input: GroupFlowStopInput): Omit<GroupFlowStop, "served"> {
  const { deployment, row } = input;
  if (row?.target?.kind === "git")
    return {
      id: input.id,
      name: input.name,
      state: "checking",
      version: undefined,
      source: row.source,
      addresses: [],
      readLine: row.git?.line ?? row.line,
      ...(row.git === undefined ? {} : { git: row.git }),
    };
  const base = {
    id: input.id,
    name: input.name,
    source: row?.source,
    addresses: input.addresses,
    ...(row?.birth === undefined ? {} : { birth: row.birth }),
  };
  // Zerops refuses its reads for good, which is no failure to say.
  if (row?.elsewhereSince !== undefined)
    return { ...base, addresses: [], state: "checking", version: undefined, movedAway: true };
  if (deployment?.state === "known" && !deploymentReadFailed(deployment)) {
    if (deployment.value.kind === "none") return { ...base, state: "empty", version: undefined };
    // A build runs now: what it builds is the stop's answer, whatever the row read before it.
    if (deployment.value.kind === "deploying") {
      const { version, previous } = deployment.value;
      return {
        ...base,
        state: "deploying",
        version: version.label === undefined ? undefined : version,
        ...(previous?.kind === "running"
          ? {
              activeWhileDeploying: {
                ...previous,
                version: runningVersion(previous.version, row) ?? previous.version,
              },
            }
          : {}),
      };
    }
    return {
      ...base,
      state: runningState(runningTone(deployment.value.version, row)),
      version: runningVersion(deployment.value.version, row),
    };
  }
  if (!deploymentReadFailed(deployment) && row?.version.label !== undefined)
    return {
      ...base,
      state: runningState(runningTone(undefined, row)),
      version: runningVersion(undefined, row),
    };
  if (!deploymentReadFailed(deployment) && input.landed !== undefined)
    return {
      ...base,
      state: "deployed",
      version: { ...NO_VERSION, name: input.landed, label: input.landed },
    };
  return {
    ...base,
    state: "checking",
    version: undefined,
    // Access still being verified is a read not made yet: no failure for a chip to say.
    ...(deploymentReadFailed(deployment) && !awaitingAccess(deployment)
      ? { readFailed: true as const }
      : {}),
    readLine: stopView({
      deployment: deployment ?? { state: "unread", waitingFor: null },
      row,
      nowMs: 0,
    }).line,
  };
}

const awaitingAccess = (deployment: Shown<Deployment> | undefined): boolean =>
  deployment?.state === "withheld" && deployment.reason === "access-unverified";

/** A stage known to run nothing, with where its first deploy stands (`stageFirstDeploy`). */
/** A Stage still being made says so, and how far (`GroupFlowStop.beingMade`). */
function withBeingMade(stop: GroupFlowStop, input: GroupFlowStopInput): GroupFlowStop {
  if (input.tier !== "stage" || stop.git !== undefined) return stop;
  const made = stageBeingMade({
    birth: stop.birth,
    firstDeploy: stop.firstDeploy,
    deploying: stop.state === "deploying",
    // A deploy over what already runs is the running Stage's, never its making.
    deployed: stop.state === "deployed" || stop.activeWhileDeploying !== undefined,
  });
  return made === undefined ? stop : { ...stop, beingMade: made };
}

function withLacks(stop: GroupFlowStop, input: GroupFlowStopInput): GroupFlowStop {
  const lacks = input.row?.lacks;
  if (lacks === undefined || stop.beingMade !== undefined) return stop;
  if (stop.state === "deploying" || input.projectStatus === "STOPPED") return stop;
  return { ...stop, lacks };
}

function withFirstDeploy(stop: GroupFlowStop, input: GroupFlowStopInput): GroupFlowStop {
  if (input.row?.target?.kind === "git") return stop;
  // Only a stage that runs nothing, or nothing known yet, waits for a first deploy.
  if (deploymentReadFailed(input.deployment)) return stop;
  if (input.tier !== "stage" || (stop.state !== "empty" && stop.state !== "checking")) return stop;
  const first = stageFirstDeploy({
    birth: input.row?.birth,
    projectStatus: input.projectStatus,
    services: input.services,
    deployment: input.deployment,
    deploys: input.row?.deploys,
    keyGap: input.row?.keyGap ?? false,
  });
  return first === undefined ? stop : { ...stop, firstDeploy: first };
}

/**
 * Where a stage's first deploy stands, the one reading every surface says it by — its cell, the
 * menu, its own page: only for a stage known to run nothing — a build HQ did not make that Zerops
 * ended failed, or as HQ's records of it say (`firstDeploy`). `undefined` while HQ has none under
 * way, or nothing can be promised.
 */
function stageSettingUp(input: {
  readonly birth?: EnvironmentBirth | null | undefined;
  readonly projectStatus?: ProjectStatus | undefined;
  readonly services?: ReadonlyArray<PlatformService> | undefined;
}): ReturnType<typeof stopImport> {
  return stopImport({
    birth: input.birth,
    projectStatus: input.projectStatus,
    services: input.services,
  });
}

export function stageFirstDeploy(input: {
  /** HQ bringing it up (`EnvironmentRow.birth`): its setting up is said only while it does. */
  readonly birth?: EnvironmentBirth | null | undefined;
  /** Its project's status, as the platform lists it. */
  readonly projectStatus?: ProjectStatus | undefined;
  /** Its services as the platform lists them; with them, nothing is said while it is being made. */
  readonly services?: ReadonlyArray<PlatformService> | undefined;
  /** What it runs, as the platform pushed it (`ZeropsProjectFlowValue.deployments`). */
  readonly deployment: Shown<Deployment> | undefined;
  /** HQ's newest job of each of its services (`EnvironmentRow.deploys`); `undefined` undeclared. */
  readonly deploys: ReadonlyArray<HqJob> | undefined;
  /** HQ holds no deploy key that works for it (`EnvironmentRow.keyGap`). */
  readonly keyGap: boolean;
}): Exclude<FirstDeploy, { readonly kind: "awaited" }> | undefined {
  const { deployment } = input;
  // Something runs or builds there: no first deploy to wait for.
  if (deployment?.state === "known" && deployment.value.kind !== "none") return undefined;
  // A build HQ did not make, which Zerops ended failed with nothing running: Zerops' word on it,
  // however long ago it was asked. One HQ made is its job's to say (`firstDeploy`).
  const failedBuild =
    deployment?.state === "known" && deployment.value.kind === "none"
      ? deployment.value.failedBuild
      : undefined;
  if (
    failedBuild !== undefined &&
    !(input.deploys ?? []).some((job) => job.processId === failedBuild.processId)
  )
    return { kind: "failed", reason: failedBuild.reason };
  const step = stageSettingUp(input);
  if (step !== undefined) return { kind: "setting-up", step };
  if (deployment?.state !== "known") return undefined;
  if (input.deploys === undefined) return undefined;
  const first = firstDeploy({ deploys: input.deploys, keyGap: input.keyGap });
  // HQ keeps the Stage's deploy key as it brings it up: no key yet is a step of that, never an
  // ask to finish it (the frame walk of 12-20 read "Stage awaits a deploy key" for seconds).
  if (first.kind === "held" && input.birth?.ended === false) return { kind: "on-its-way" };
  return first.kind === "awaited" ? undefined : first;
}

function runningState(tone: GroupRowTone): GroupFlowStopState {
  switch (tone) {
    case "bad":
      return "failed";
    case "pending":
      return "deploying";
    default:
      return "deployed";
  }
}

/**
 * Where the unreadable environments belong. An unreadable one whose tier is not told is production
 * while no production was read, else a stage: it is never an application without it.
 */
function unreadPlaces(input: GroupFlowInput): {
  readonly production: boolean;
  readonly stages: ReadonlyArray<string>;
} {
  const productionRead = input.stops.some((stop) => stop.tier === "production");
  const unread = input.unread ?? [];
  const isProduction = (entry: UnreadEnvironment) =>
    entry.tier === "production" || (entry.tier === null && !productionRead);
  return {
    production: unread.some(isProduction),
    stages: unread.filter((entry) => !isProduction(entry)).map((entry) => entry.name ?? "Stage"),
  };
}

function productionOf(stop: GroupFlowStop | undefined, input: GroupFlowInput): GroupFlowProduction {
  const creation = input.pending.find((entry) => entry.kind === "production");
  if (stop === undefined && creation !== undefined)
    return { kind: "creating", line: PRODUCTION_SETTING_UP, creation };
  if (stop === undefined) {
    if (unreadPlaces(input).production) return { kind: "unread", line: UNREAD_ENVIRONMENT_LINE };
    // A production of its own, held, unread or being made, wins over what somebody said.
    return input.outside == null
      ? { kind: "absent" }
      : { kind: "outside", addresses: input.outside.addresses };
  }
  if (stop.git !== undefined)
    return {
      kind: stop.git.standing === "pushed" ? "pushed" : "checking",
      stop,
      line: stop.git.line,
    };
  const line =
    stop.state === "checking"
      ? (stop.readLine ?? CHECKING_WHAT_RUNS)
      : (stop.version?.label ?? NOTHING_DEPLOYED);
  const candidate = releaseAvailable(input)
    ? { tag: input.release.suggestion, waiting: input.release.waiting }
    : undefined;
  if (stop.state === "failed") return { kind: "deploy-failed", stop, line, candidate };
  if (stop.state === "checking") return { kind: "checking", stop, line };
  if (input.release.inFlight !== undefined)
    return { kind: "releasing", stop, line, tag: input.release.inFlight };
  // The platform's build on production says one is on its way before HQ records the release.
  if (stop.state === "deploying") return { kind: "deploying", stop, line: PRODUCTION_DEPLOYING };
  if (candidate !== undefined) return { kind: "ready-to-release", stop, line, candidate };
  return { kind: stop.state === "empty" ? "empty" : "live", stop, line };
}

/** Release is offered where something is counted, or where what production runs cannot be told. */
function releaseAvailable(input: GroupFlowInput): boolean {
  const { waiting, untold } = input.release;
  return releaseAllowed(input) && (waiting > 0 || untold.length > 0);
}

function releaseAllowed(input: GroupFlowInput): boolean {
  return (
    input.release.gate.allowed &&
    !input.stops.some((stop) => stop.tier === "production" && stop.row?.git?.blocked)
  );
}

/** One project's flow, from what the surfaces already read for it. */
export function groupFlow(input: GroupFlowInput): GroupFlow {
  const landedCode = input.merged.some((pull) => pull.kind === "code");
  const main: GroupFlowMain = {
    head: input.mainHead === undefined ? undefined : shortCommit(input.mainHead),
    hasCode: input.mainHasCode ?? (landedCode ? true : undefined),
    notLive: input.release.waiting,
    releaseSummary: input.release.summary,
    notLiveAtLeast: input.release.waitingAtLeast,
  };
  const stops = input.stops.map((stop) =>
    withLacks(withBeingMade(withFirstDeploy(stopOf(stop), stop), stop), stop),
  );
  const stages = stops.filter((_, index) => input.stops[index]?.tier === "stage");
  const stagesById = new Map(stages.map((stop) => [stop.id, stop]));
  const mainStages = input.mainStages?.flatMap(({ id }) => {
    const stop = stagesById.get(id);
    return stop === undefined ? [] : [stop];
  });
  const productionStop = stops.find((_, index) => input.stops[index]?.tier === "production");
  const production = productionOf(productionStop, input);
  const pullRequests = [...input.pullRequests].sort(byNewest);
  // The listed member wins: a creation the listing already holds is drawn from there.
  const listed = new Set([
    ...input.mates.map((entry) => entry.projectId),
    ...input.stops.flatMap((entry) =>
      entry.row?.target === undefined
        ? [entry.id]
        : entry.row.target.kind === "zerops"
          ? [entry.row.target.projectId]
          : [],
    ),
  ]);
  const pending = input.pending.filter((entry) => !listed.has(entry.projectId));
  const comingMates = pending
    .filter((entry) => entry.kind === "mate")
    .map((entry): GroupFlowMate => ({
      projectId: entry.projectId,
      name: entry.name,
      waiting: false,
      talked: false,
      coming: {
        ...(entry.face === undefined ? {} : { face: entry.face }),
        ...(entry.failed === true ? { failed: true } : {}),
      },
    }));
  return {
    groupId: input.groupId,
    mates: [...input.mates, ...comingMates],
    pullRequests: pullRequests.map((pull) => ({ pull })),
    main,
    stages,
    mainStages,
    creatingStages: pending.filter((entry) => entry.kind === "stage"),
    production,
    unreadStages: unreadPlaces(input).stages,
  };
}

/** A place's door (`applicationPlaces`), live or pending. */
export type GroupFlowAddress = PlaceDoor;
