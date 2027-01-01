import { deployStand } from "../../../zerops/hq/deployEnd.ts";
import { stageSourceName, type HqStage } from "@t3tools/shared/hqStage";
import type { GroupEnvironmentRowInput } from "../../../zerops/groupDeploys.ts";
import { stopKeyGap } from "../../../zerops/flow/stopDetail.ts";
import { otherVersions, otherVersionWords, serviceRun } from "../../../zerops/serviceRun.ts";
import { stageMadeSaid, STAGE_SETTING_UP } from "../../../zerops/stopComing.ts";
import { stagesBeingRemovedOf } from "../project/stagesBeingRemoved.ts";
import type { PlaceStateWord, StateTone } from "./placeRows.ts";
import {
  CHECKING_WHAT_RUNS,
  deployActivatedAt,
  deployBuilding,
  type Deployment,
} from "../../../zerops/flow/deployment.ts";
import type { GitDelivery } from "../../../zerops/gitDelivery.ts";
import {
  groupFlow,
  type GroupFlowStop,
  type GroupFlowStopInput,
} from "../../../zerops/groupFlow.ts";
import { nameUnderApp } from "../../../zerops/groups.ts";
import { MOVED_AWAY } from "../../../zerops/movedAway.ts";
import type { Shown } from "../../../zerops/knowledge/known.ts";
import { summarizeEnvironmentServices } from "../../../zerops/environmentSummary.ts";
import type { ReleaseFailure } from "../../../zerops/releaseFacts.ts";
import {
  stageLacksSentence,
  stageLacksState,
  missingValues,
  STAGE_RESTARTING,
  type StageLacks,
} from "../../../zerops/stageLacks.ts";
import { RELEASE_STATUS_UNKNOWN } from "../../../zerops/release.ts";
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
import {
  productionStanding,
  PRODUCTION_FAILED,
  type ChipState,
} from "../../../zerops/work/placeLine.ts";
import type { ProjectionReads } from "../../store.ts";
import { applicationFlow, type ApplicationFlowKey } from "../applicationFlow.ts";
import { knownStructure } from "../../families/hqNavigation.ts";
import { placedInApplication } from "../hqNavigation.ts";
import { hqOperationOf } from "../hqOperation.ts";
import { placeCreations } from "../placeOperations.ts";
import { releaseOfProject } from "../project/projectRelease.ts";
import { projectFlow } from "../projectFlow.ts";
import { placedServicesGone } from "../placedServices.ts";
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

export type { ChipState } from "../../../zerops/work/placeLine.ts";

/** What a chip says: its stops, their state and the facts that state names. */
export interface ProductionChip {
  readonly git?: GitDelivery;
  readonly label: ChipLabel;
  readonly state: ChipState;
  readonly readLine?: string | undefined;
  /** What serves now: a release's tag, a hand-made name, a stage's branch. */
  readonly version?: string | undefined;
  /** While failed: HQ cannot tell how the release ended. */
  readonly releaseUnknown?: true;
  /** What is on its way, while releasing — and while down or stopped, where one is. */
  readonly next?: string | undefined;
  /** The release `next` rolls production back to, where it is a roll back: it is said by it. */
  readonly rollsBackTo?: string | undefined;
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
  readonly stages?: ReadonlyArray<ProductionChip & { readonly name: string }>;
  /** While moving: the work's word. While unknown: the word that keeps it so. */
  readonly platform?: PlatformBlock;
  /** While moving: that work as a place says it, "Restarting". */
  readonly work?: string | undefined;
  /** While lacking or restarting: the values. */
  readonly lacks?: StageLacks | undefined;
}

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

/** Unknown, with the platform's word beside it: "unknown · api Upgrading". */
export function unknownWords(platform: PlatformBlock | undefined): string {
  return platform === undefined ? "unknown" : unknownSaying(platform.object, platform.status);
}

/** The platform's work on a place, in its word: "Restarting". */
export function movingWord(platform: PlatformBlock | undefined): string {
  return platform === undefined ? "Unknown" : platformWork(platform.status);
}

export function stageSource(stage: HqStage | undefined) {
  return stage === undefined
    ? undefined
    : {
        branch: stageSourceName(stage.source),
        behind: stage.selection.some(({ behind }) => behind),
      };
}

export function placeWords(
  chip: ProductionChip,
  name = chip.label === "prod" ? "Production" : "Stage",
) {
  const { git, lacks } = chip;
  const word = (text: string, tone: StateTone, moving = false, brief?: string): PlaceStateWord => ({
    word: text,
    tone,
    moving,
    ...(brief === undefined ? {} : { brief }),
  });
  const stateOfChip = (): PlaceStateWord => {
    if (git !== undefined) {
      switch (git.standing) {
        case "pushing":
          return word("Pushing", "info", true);
        case "partly":
          return word("Partly pushed", "warning");
        case "unresolved":
          return word("Not known", "neutral");
        case "refused":
          return word("Push failed", "danger", false, "Failed");
        case "not-released":
          return word("Nothing pushed yet", "neutral", false, "Empty");
        case "checking":
          return word("Checking what was pushed", "neutral", true, "Checking");
        case "pushed":
          return chip.state === "failed"
            ? word("CI failed", "danger", false, "Failed")
            : word("Pushed", "success");
      }
    }
    switch (chip.state) {
      case "hidden":
        return word("No access", "neutral");
      case "moved-away":
        return word(MOVED_AWAY, "neutral", false, "Moved");
      case "removing":
        return word("Being removed", "info", true, "Removing");
      case "creating":
        return word(STAGE_SETTING_UP, "info", true, "Creating");
      case "releasing":
        return word("Deploying", "info", true, "Building");
      case "stopped":
        return word("Stopped", "neutral");
      case "missing-key":
        return word("No deploy key", "warning");
      case "invalid-key":
        return word("Deploy key refused", "warning");
      case "lacking":
        return word(
          stageLacksState(lacks ?? { missing: [], restarting: false }),
          "warning",
          false,
          "Missing",
        );
      case "restarting":
        return word(STAGE_RESTARTING, "info", true);
      case "moving":
        return { ...word(movingWord(chip.platform), "info", true), away: true };
      case "down":
        return word("Down", "danger");
      case "failed":
        if (chip.releaseUnknown === true) return word(RELEASE_STATUS_UNKNOWN, "neutral");
        return word(
          chip.label === "prod" ? PRODUCTION_FAILED : "Deploy failed",
          "danger",
          false,
          "Failed",
        );
      case "unverified":
        return word("Checking what runs", "neutral", true, "Checking");
      case "unknown": {
        if (chip.platform === undefined) return word("Not known", "neutral");
        const said = unknownWords(chip.platform);
        return word(said.charAt(0).toUpperCase() + said.slice(1), "neutral");
      }
      case "changed":
        return word("Changed by hand", "warning");
      case "recorded":
        return word("Not known", "neutral");
      case "behind":
        return chip.readLine === undefined
          ? word("Not known", "neutral")
          : word(`Behind ${chip.readLine}`, "warning");
      case "empty":
        return chip.label === "prod"
          ? word("Not released yet", "neutral", false, "Not live")
          : word("Not deployed yet", "neutral", false, "Empty");
      case "waiting":
      case "ok":
        return word(chip.label === "prod" ? "Live" : "Running", "success");
    }
  };
  const state = stateOfChip();
  const version = chip.version === undefined ? "" : ` ${chip.version}`;
  const line =
    chip.state === "lacking" && lacks !== undefined
      ? stageLacksSentence(name, lacks)
      : chip.state === "moved-away"
        ? `${name} moved to another organization`
        : `${name}${version}, ${state.word}`;
  let second = chip.state === "behind" ? undefined : chip.readLine;
  if (lacks !== undefined && !lacks.restarting)
    second =
      chip.state === "releasing" ? stageLacksSentence(name, lacks) : missingValues(lacks.missing);
  else if (chip.next !== undefined)
    second = productionStanding({ inFlight: chip.next, rollsBackTo: chip.rollsBackTo }).text;
  else if (chip.untold !== undefined) second = UNTOLD_WORDS.runs(chip.untold);
  else if ((chip.state === "down" || chip.state === "stopped") && chip.waiting !== undefined)
    second = `${changesCountWords(chip.waiting, chip.waitingAtLeast === true, chip.changeCount)} waiting`;
  return { chip, state, line, second };
}

export function chipWords(chip: ProductionChip & { readonly name?: string }): string {
  if (chip.stages !== undefined)
    return `Stages: ${chip.stages.map((stage) => chipWords(stage)).join(", ")}`;
  const { name } = chip;
  const { line, second } = placeWords(chip, name);
  return second === undefined || chip.state === "lacking" ? line : `${line}. ${second}`;
}

function severalStages(
  stages: ReadonlyArray<ProductionChip & { readonly name: string }>,
): ProductionChip {
  const priority: ChipState[] = [
    "down",
    "failed",
    "invalid-key",
    "missing-key",
    "lacking",
    "changed",
    "unknown",
    "unverified",
    "recorded",
    "releasing",
    "restarting",
    "moving",
    "creating",
    "removing",
    "behind",
    "hidden",
  ];
  const here = stages.filter((stage) => stage.state !== "moved-away");
  for (const state of priority) {
    const worst = here.find((stage) => stage.state === state);
    if (worst !== undefined) return { ...worst, stages };
  }
  const state =
    here.length === 0
      ? "moved-away"
      : here.every((stage) => stage.state === "stopped")
        ? "stopped"
        : here.every((stage) => stage.state === "empty")
          ? "empty"
          : "ok";
  return { label: "stage", state, stages };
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
        readonly environmentInputs?: ReadonlyArray<
          Pick<GroupEnvironmentRowInput, "keyHeld" | "keyInvalid" | "stage" | "services"> & {
            readonly id: string;
          }
        >;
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
  /**
   * How Production's last release ended where it did not land (`projectRelease.failed`), whatever
   * its place's one word says: a refused deploy key hides none of it. Absent where it landed.
   */
  readonly releaseEnded?: "failed" | "not-known" | undefined;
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

const awaitsVersion = (deployment: Shown<Deployment> | undefined): boolean =>
  deployment !== undefined &&
  (deployment.state !== "known" ||
    deployment.coverage !== "complete" ||
    deployment.freshness.kind === "stale" ||
    deployment.freshness.kind === "paused");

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
  readonly releaseFailed: boolean | "not-known";
  readonly removing?: Readonly<Record<string, number | null>>;
  /**
   * HQ's Put live still runs: its last step sends the first release, so a Production whose
   * services stand already with nothing on them is still being created.
   */
  readonly productionBeingMade?: boolean | undefined;
  /** A place's services Zerops answers are gone (`placedServicesGone`): their deploys stand nowhere. */
  readonly goneOf?: ((stopId: string) => ReadonlyArray<string> | undefined) | undefined;
  /** Production's services whose commit cannot be told (`ZeropsReleaseOffer.untold`). */
  readonly untold: ReadonlyArray<string> | undefined;
  /** How the application's releases ended in Production (`releasesEnded`). */
  readonly ended?: ReadonlyArray<ReleaseEndedEvent> | undefined;
}): PlaceLineRead {
  const { flow, itemOf, nameOf, deploymentOf } = input;
  const releases = releasesAnswer(input.releases);
  const releaseEnded = !input.releaseFailed
    ? undefined
    : input.releaseFailed === "not-known" ||
        (releases.kind === "answered" && releases.failure?.kind === "not-known")
      ? "not-known"
      : "failed";
  const servingOf = (item: PlatformItem | undefined): StopServing =>
    item === undefined
      ? { kind: "unknown" }
      : stopServing({
          projectStatus: item.status,
          services: item.services?.statuses,
          routes: (item.addresses ?? []).filter(({ state }) => state === "live"),
        });
  const { production, main } = flow;
  const environments = new Map(input.releases?.environmentInputs?.map((row) => [row.id, row]));
  const places: Record<string, PlaceLineFacts> = {};
  const factsOf = (stop: GroupFlowStop, label: ChipLabel): ProductionChip => {
    const prod = label === "prod";
    const deployment = deploymentOf(stop.id);
    const item = itemOf(stop.id);
    const env = environments.get(stop.id);
    const versionRead = !awaitsVersion(deployment);
    const served = versionRead ? stop.served?.label : undefined;
    const version = prod
      ? served
      : versionRead
        ? (stop.version?.name ??
          (stop.source === "—" ? undefined : stop.source) ??
          stop.version?.label)
        : undefined;
    const building = versionRead ? deployBuilding(deployment) : undefined;
    const gone = input.goneOf?.(stop.id) ?? [];
    const services = (env?.services ?? []).filter(({ hostname }) => !gone.includes(hostname));
    const jobs = prod
      ? []
      : services.flatMap(({ deploy }) =>
          deploy === undefined ? [] : [deployStand(deploy.latest)],
        );
    const deploying = prod
      ? production.kind === "releasing" || production.kind === "deploying"
      : stop.state === "deploying" ||
        (stop.firstDeploy?.kind !== "held" && jobs.includes("moving"));
    const serving = underDeploy(servingOf(item), deploying);
    const wait =
      prod && main.notLive > 0
        ? {
            waiting: main.notLive,
            ...(main.notLiveAtLeast ? { waitingAtLeast: true as const } : {}),
            changeCount: main.releaseSummary?.changeCount,
          }
        : {};
    const decide = (): ProductionChip => {
      if (stop.movedAway === true) return { label, state: "moved-away" };
      if (deployment?.state === "withheld")
        return { label, state: deployment.reason === "access-denied" ? "hidden" : "unverified" };
      if (input.removing?.[stop.id] !== undefined) return { label, state: "removing" };
      if (
        stop.beingMade !== undefined ||
        (prod &&
          input.productionBeingMade &&
          served === undefined &&
          !input.releaseFailed &&
          !deploying)
      )
        return {
          label,
          state: "creating",
          readLine: stop.beingMade && stageMadeSaid(stop.beingMade),
        };
      const git = stop.git;
      if (git !== undefined) {
        const state =
          git.standing === "pushing"
            ? "releasing"
            : git.standing === "pushed"
              ? git.repositories.some(
                  (repo) =>
                    repo.confirmed !== undefined && repo.job?.evidence?.ci?.verdict === "failed",
                )
                ? "failed"
                : "ok"
              : git.standing === "unresolved"
                ? "unknown"
                : git.standing === "checking"
                  ? "unverified"
                  : git.standing === "not-released"
                    ? "empty"
                    : "failed";
        return { label, state, git, readLine: git.line, version: git.version };
      }
      const base = { label, version };
      if (
        deploying &&
        (versionRead || jobs.includes("moving") || (prod && production.kind === "releasing"))
      ) {
        const next = prod
          ? production.kind === "releasing"
            ? production.tag
            : building?.version.label
          : undefined;
        return {
          ...base,
          state: "releasing",
          lacks: stop.lacks,
          next: next === served ? undefined : next,
          rollsBackTo:
            next !== undefined && releases.kind === "answered"
              ? releases.rollbacks[next]
              : undefined,
        };
      }
      if (serving.kind === "stopped") return { ...base, state: "stopped", ...wait };
      if (stop.lacks === undefined && serving.kind === "down")
        return { ...base, state: "down", ...wait };
      const gap = env && stopKeyGap({ ...env, project: stop.name });
      if (gap !== undefined || stop.firstDeploy?.kind === "held")
        return { label, state: gap?.kind === "invalid" ? "invalid-key" : "missing-key" };
      if (stop.lacks !== undefined)
        return {
          label,
          state: stop.lacks.restarting ? "restarting" : "lacking",
          lacks: stop.lacks,
        };
      if (serving.kind === "moving")
        return {
          ...base,
          state: "moving",
          platform: serving.platform,
          work: movingWord(serving.platform),
        };
      if (prod && releaseEnded !== undefined)
        return {
          ...base,
          state: "failed",
          ...(releaseEnded === "not-known" ? { releaseUnknown: true } : {}),
        };
      if (
        !prod &&
        (stop.state === "failed" ||
          stop.firstDeploy?.kind === "failed" ||
          jobs.includes("failed") ||
          jobs.includes("refused"))
      )
        return { ...base, state: "failed" };
      if (jobs.includes("unknown") || stop.firstDeploy?.kind === "unresolved" || stop.readFailed)
        return { label, state: "unknown", readLine: stop.readLine };
      if (!versionRead) return { label, state: "unverified" };
      const others = otherVersions(services);
      if (others.length > 0)
        return { ...base, state: "changed", readLine: otherVersionWords(others) };
      const runs = services.map(serviceRun);
      if (
        stop.state === "empty" ||
        (runs.every((run) => run.kind === "nothing") &&
          runs.some((run) => run.kind === "nothing" && run.last !== null))
      )
        return { label, state: "empty", ...wait };
      if (runs.some((run) => run.kind === "recorded"))
        return {
          label,
          state: "recorded",
          readLine: prod ? undefined : "the merged code, last put live by Mate",
        };
      if (serving.kind === "unknown")
        return serving.blocked === undefined
          ? { label, state: "unverified" }
          : { ...base, state: "unknown", platform: serving.blocked };
      if (stop.state === "checking" || (prod && production.kind === "checking"))
        return { label, state: "unverified", readLine: stop.readLine ?? CHECKING_WHAT_RUNS };
      if (prod && served === undefined) return { label, state: "empty", ...wait };
      if (prod && input.untold?.length) return { ...base, state: "unknown", untold: input.untold };
      const source = stageSource(env?.stage);
      if (source?.behind) return { ...base, state: "behind", readLine: source.branch };
      return { ...base, state: prod && main.notLive > 0 ? "waiting" : "ok", ...wait };
    };
    const chip = decide();
    const hidden =
      chip.state === "hidden" || chip.state === "removing" || chip.state === "moved-away";
    const current = versionRead && !hidden && chip.state !== "recorded";
    places[stop.id] = {
      name: nameOf(stop),
      chip,
      serving: serving.kind,
      down: serving.kind === "down" && !hidden ? serving.services : [],
      since:
        !current || chip.state === "empty"
          ? undefined
          : prod
            ? releaseLiveAt(input.ended ?? [], served)
            : (deployActivatedAt(deployment) ?? item?.services?.deployedAt),
      addressPending: item?.addresses?.some(({ state }) => state === "pending"),
      building: building !== undefined,
      versionRead: current,
      version: current && chip.state !== "empty" ? served : undefined,
    };
    return chip;
  };
  const prodChip: ProductionChip | undefined =
    "stop" in production
      ? factsOf(production.stop, "prod")
      : production.kind === "creating"
        ? { label: "prod", state: "creating" }
        : production.kind === "unread"
          ? { label: "prod", state: "unverified", readLine: production.line }
          : undefined;
  const stages = flow.stages.map((stop) => ({ ...factsOf(stop, "stage"), name: nameOf(stop) }));
  return {
    ...(releaseEnded === undefined ? {} : { releaseEnded }),
    releases,
    production: prodChip,
    stages:
      stages.length > 1
        ? severalStages(stages)
        : (stages[0] ??
          (flow.creatingStages.length > 0 ? { label: "stage", state: "creating" } : undefined)),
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
  const release = read.derived(releaseOfProject, { orgId, appId });
  const gone = read.derived(placedServicesGone, { orgId, appId });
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
    releaseFailed: release.failedUnknown ? "not-known" : release.failed !== null,
    removing: stagesBeingRemovedOf(read, { orgId, appId }),
    productionBeingMade: hqOperationOf(putLive, "put_live").kind === "going",
    goneOf: (stopId) => gone[stopId],
    untold: input.release.untold,
    ended: read.derived(releasesEnded, { orgId, appId, viewer }),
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
