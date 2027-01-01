/**
 * A Zerops status, read once where it enters (docs/internals/zerops/platform-data-architecture.md,
 * Platform states): the exact word of the SDK's list for its kind, or unknown with the word
 * received. Decisions branch on these words in their own owners; the view here gives each word its
 * label and default tone, the same on every surface.
 *
 * @module zerops/platformStatus
 */
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import type { ServiceVersion } from "./serviceVersion.ts";

/** A word outside its kind's list: read as received, never running, ended, serving or failed. */
export interface UnknownStatus {
  readonly unknown: string;
}

/** The SDK's service stack statuses (zerops-go `ServiceStackStatusEnum`). */
const SERVICE_WORDS = [
  "NEW",
  "CREATING",
  "ACTIVE",
  "STOPPING",
  "STOPPED",
  "STARTING",
  "RESTARTING",
  "RELOADING",
  "DELETING",
  "DELETED",
  "FAILED",
  "ACTION_FAILED",
  "UPGRADING",
  "READY_TO_DEPLOY",
  "REPAIRING",
  "CONTAINER_FAILED",
  "MOVING_CONTAINER",
  "SCALING",
  "REPAIR_FAILED",
  "SERVICE_CREATING",
  "SERVICE_ACTIVE",
  "SERVICE_STOPPING",
  "SERVICE_STOPPED",
  "SERVICE_STARTING",
  "SERVICE_RESTARTING",
  "SERVICE_RELOADING",
  "SERVICE_DELETING",
  "SERVICE_DELETED",
  "SERVICE_FAILED",
  "SERVICE_ACTION_FAILED",
  "SERVICE_REPAIRING",
  "SERVICE_CONTAINER_FAILED",
  "SERVICE_MOVING_CONTAINER",
  "SERVICE_UPGRADING",
  "SERVICE_SCALING",
  "SERVICE_REPAIR_FAILED",
] as const;
export type ServiceStatusWord = (typeof SERVICE_WORDS)[number];
export type ServiceStatus = ServiceStatusWord | UnknownStatus;

/** The SDK's project statuses (zerops-go `ProjectStatusEnum`). */
const PROJECT_WORDS = [
  "NEW",
  "CREATING",
  "ACTIVE",
  "DELETING",
  "FAILED",
  "STOPPING",
  "STOPPED",
  "STARTING",
] as const;
export type ProjectStatusWord = (typeof PROJECT_WORDS)[number];
export type ProjectStatus = ProjectStatusWord | UnknownStatus;

/** A serving runtime in one of these serves nothing. */
export const SERVICE_DOWN_WORDS = [
  "FAILED",
  "ACTION_FAILED",
  "CONTAINER_FAILED",
  "REPAIR_FAILED",
  "SERVICE_FAILED",
  "SERVICE_ACTION_FAILED",
  "SERVICE_CONTAINER_FAILED",
  "SERVICE_REPAIR_FAILED",
] as const satisfies ReadonlyArray<ServiceStatusWord>;

const SERVICE_SET: ReadonlySet<string> = new Set(SERVICE_WORDS);
const PROJECT_SET: ReadonlySet<string> = new Set(PROJECT_WORDS);

const isServiceWord = (word: string): word is ServiceStatusWord => SERVICE_SET.has(word);
const isProjectWord = (word: string): word is ProjectStatusWord => PROJECT_SET.has(word);

export function serviceStatusOf(word: string): ServiceStatus {
  return isServiceWord(word) ? word : { unknown: word };
}

export function projectStatusOf(word: string): ProjectStatus {
  return isProjectWord(word) ? word : { unknown: word };
}

/** `ProcessStatusEnum` of the SDK, as its list spells it. */
export const PROCESS_WORDS = [
  "PENDING",
  "RUNNING",
  "ROLLBACKING",
  "CANCELING",
  "FINISHED",
  "FAILED",
  "CANCELED",
] as const;
export type ProcessStatusWord = (typeof PROCESS_WORDS)[number];
export type ProcessStatus = ProcessStatusWord | UnknownStatus;

const PROCESS_SET: ReadonlySet<string> = new Set(PROCESS_WORDS);
const PROCESS_RUNNING: ReadonlySet<ProcessStatus> = new Set([
  "PENDING",
  "RUNNING",
  "ROLLBACKING",
  "CANCELING",
]);
const PROCESS_ENDED: ReadonlySet<ProcessStatus> = new Set(["FINISHED", "FAILED", "CANCELED"]);

export function processStatusOf(word: string): ProcessStatus {
  return PROCESS_SET.has(word) ? (word as ProcessStatusWord) : { unknown: word };
}

/** The process still runs. A word this build does not know is neither running nor ended. */
export const processRunning = (status: ProcessStatus): boolean => PROCESS_RUNNING.has(status);

/** The process ended, whichever way. A word this build does not know is neither running nor ended. */
export const processEnded = (status: ProcessStatus): boolean => PROCESS_ENDED.has(status);

/** `AppVersionStatusEnum` of the SDK, as its list spells it (`CANCELLED`, two Ls, unlike a process). */
export const APP_VERSION_WORDS = [
  "UPLOADING",
  "WAITING_TO_BUILD",
  "BUILDING",
  "BUILD_FAILED",
  "BUILD_VALIDATION_FAILED",
  "PREPARING_RUNTIME",
  "PREPARING_RUNTIME_FAILED",
  "WAITING_TO_DEPLOY",
  "DEPLOYING",
  "DEPLOY_FAILED",
  "ACTIVE",
  "BACKUP",
  "CANCELLED",
] as const;
export type AppVersionStatusWord = (typeof APP_VERSION_WORDS)[number];
export type AppVersionStatus = AppVersionStatusWord | UnknownStatus;

const APP_VERSION_SET: ReadonlySet<string> = new Set(APP_VERSION_WORDS);

export function appVersionStatusOf(word: string): AppVersionStatus {
  return APP_VERSION_SET.has(word) ? (word as AppVersionStatusWord) : { unknown: word };
}

const APP_VERSION_RUNNING: ReadonlySet<AppVersionStatus> = new Set([
  "UPLOADING",
  "WAITING_TO_BUILD",
  "BUILDING",
  "PREPARING_RUNTIME",
  "WAITING_TO_DEPLOY",
  "DEPLOYING",
]);

/** Whether a version's pipeline still runs, on a word that says so; an unknown word does not. */
export function appVersionRunning(status: AppVersionStatus): boolean {
  return APP_VERSION_RUNNING.has(status);
}

/** A status of any kind this module decodes. */
export type PlatformStatusOfAnyKind =
  | ServiceStatus
  | ProjectStatus
  | ProcessStatus
  | AppVersionStatus;

/** `READY_TO_DEPLOY` reads `Ready to deploy`, `SERVICE_UPGRADING` `Upgrading`; an unknown word as received. */
export function platformLabel(status: PlatformStatusOfAnyKind): string {
  if (typeof status !== "string") return status.unknown;
  const bare = status.startsWith("SERVICE_") ? status.slice("SERVICE_".length) : status;
  const words = bare.replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A service's tone: red failed, blue moving, green running, grey at rest or unknown. */
export type ZeropsServiceTone = Extract<ServiceStatusToneId, "failed" | "busy" | "ok" | "off">;

/**
 * Whether a service runs, by Zerops' word alone. The one table of this product: every reader asks
 * `serviceStands` or `serviceRunsCode` and compares no word itself. The cases it is held to
 * (`runs-cases.json`) are the same bytes in zcp (`internal/platform`) and in HQ
 * (`internal/zerops`). Not here: whether it answers, and whether a person may start or stop it.
 */
export type RunWord =
  | "not known"
  | "running"
  | "starting"
  /** It comes back by itself: a restart, a reload, an upgrade, a repair, a move. */
  | "changing"
  | "stopping"
  | "stopped"
  | "failed"
  /** Nothing is deployed to it yet. */
  | "empty"
  | "gone";

const STANDS: Record<BareServiceWord, RunWord> = {
  NEW: "starting",
  CREATING: "starting",
  STARTING: "starting",
  ACTIVE: "running",
  // Zerops adds or takes resources while it runs.
  SCALING: "running",
  RESTARTING: "changing",
  RELOADING: "changing",
  UPGRADING: "changing",
  REPAIRING: "changing",
  MOVING_CONTAINER: "changing",
  STOPPING: "stopping",
  STOPPED: "stopped",
  FAILED: "failed",
  ACTION_FAILED: "failed",
  CONTAINER_FAILED: "failed",
  REPAIR_FAILED: "failed",
  READY_TO_DEPLOY: "empty",
  DELETING: "gone",
  DELETED: "gone",
};

/** How the service stands by its status; a word outside the list, or none read, is not known. */
export function serviceStands(status: ServiceStatus | undefined): RunWord {
  const bare = status === undefined ? undefined : bareStatus(status);
  return typeof bare === "string" ? STANDS[bare] : "not known";
}

/** The names of the services that stop, are stopped or are gone: nothing serves there. */
export const servicesDown = (
  services: ReadonlyArray<{ readonly name: string; readonly status: ServiceStatus }>,
): ReadonlyArray<string> =>
  services.flatMap(({ name, status }) => {
    const stands = serviceStands(status);
    return stands === "stopping" || stands === "stopped" || stands === "gone" ? [name] : [];
  });

/**
 * Whether the service holding a dev copy is one of `down` (`servicesDown`), whatever the copy last
 * read. `host` is a service's name, or a pool lease's alias, `<pool>-<number>`: a service's name
 * holds no dash.
 */
export const copyServiceDown = (host: string, down: ReadonlyArray<string>): boolean =>
  down.includes(host.split("-")[0]!);

/** A runtime started without code can serve a dev process that Zerops does not report. */
export function serviceRunsCode(
  status: ServiceStatus | undefined,
  version: ServiceVersion,
): RunWord {
  const stands = serviceStands(status);
  if (stands !== "running") return stands;
  if (version.kind === "empty") return "empty";
  return version.kind === "deployed" ? "running" : "not known";
}

const TONE: Record<RunWord, ZeropsServiceTone> = {
  "not known": "off",
  running: "ok",
  starting: "busy",
  changing: "busy",
  stopping: "busy",
  stopped: "off",
  failed: "failed",
  empty: "off",
  gone: "busy",
};

export function platformTone(status: ServiceStatus): ZeropsServiceTone {
  return bareStatus(status) === "DELETED" ? "off" : TONE[serviceStands(status)];
}

/** Whether Zerops says the container failed: such a one is stopped and started, not asked again. */
export const containerFailed = (status: ServiceStatus | undefined): boolean =>
  status !== undefined && platformTone(status) === "failed";

/** The platform is at work on it: starting, stopping, restarting, creating, deleting or the like. */
export function platformMoves(status: ServiceStatus | ProjectStatus): boolean {
  return platformTone(status) === "busy";
}

/** What the platform does to it (`platformMoves`), in one word: a `NEW` service is being created. */
export function platformWork(status: ServiceStatus | ProjectStatus): string {
  return platformLabel(status === "NEW" ? "CREATING" : status);
}

/** The word Zerops sent, known or not, for a reason that quotes the platform: "project is STOPPED". */
export function platformWord(status: PlatformStatusOfAnyKind): string {
  return typeof status === "string" ? status : status.unknown;
}

/** What a surface says where a platform word keeps it from concluding: "unknown · api Upgrading". */
export function unknownSaying(object: string, status: PlatformStatusOfAnyKind): string {
  return `unknown · ${object} ${platformLabel(status)}`;
}

/** A stack word without its `SERVICE_` form: `SERVICE_ACTIVE` and `ACTIVE` mean one state. */
export type BareServiceWord = Exclude<ServiceStatusWord, `SERVICE_${string}`>;

/** The word without its `SERVICE_` prefix; an unknown word stays unknown. */
export function bareStatus(status: ServiceStatus): BareServiceWord | UnknownStatus {
  if (typeof status !== "string") return status;
  return (
    status.startsWith("SERVICE_") ? status.slice("SERVICE_".length) : status
  ) as BareServiceWord;
}

/** Whether the status is one of an owner's words, in either form; an unknown word is none. */
export function serviceStatusIn(
  status: ServiceStatus,
  words: ReadonlySet<BareServiceWord>,
): boolean {
  const bare = bareStatus(status);
  return typeof bare === "string" && words.has(bare);
}

/** Whether two reads say the same word: an unknown word equals the same unknown word. */
export function sameStatus(
  left: PlatformStatusOfAnyKind | null,
  right: PlatformStatusOfAnyKind | null,
): boolean {
  const word = (status: PlatformStatusOfAnyKind | null) =>
    status === null || typeof status === "string" ? status : `?${status.unknown}`;
  return word(left) === word(right);
}
