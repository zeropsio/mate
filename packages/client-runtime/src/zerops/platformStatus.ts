/**
 * A Zerops status, read once where it enters (docs/internals/zerops/platform-data-architecture.md,
 * Platform states): the exact word of the SDK's list for its kind, or unknown with the word
 * received. Decisions branch on these words in their own owners; the view here gives each word its
 * label and default tone, the same on every surface.
 *
 * @module zerops/platformStatus
 */
import type { ServiceStatusToneId } from "@t3tools/shared/brand";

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

/** `READY_TO_DEPLOY` reads `Ready to deploy`, `SERVICE_UPGRADING` `Upgrading`; an unknown word as received. */
export function platformLabel(status: ServiceStatus | ProjectStatus): string {
  if (typeof status !== "string") return status.unknown;
  const bare = status.startsWith("SERVICE_") ? status.slice("SERVICE_".length) : status;
  const words = bare.replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A service's tone: red failed, blue moving, green running, grey at rest or unknown. */
export type ZeropsServiceTone = Extract<ServiceStatusToneId, "failed" | "busy" | "ok" | "off">;

const SERVICE_TONE: Record<ServiceStatusWord, ZeropsServiceTone> = {
  ACTIVE: "ok",
  SERVICE_ACTIVE: "ok",
  STOPPED: "off",
  SERVICE_STOPPED: "off",
  READY_TO_DEPLOY: "off",
  DELETED: "off",
  SERVICE_DELETED: "off",
  FAILED: "failed",
  SERVICE_FAILED: "failed",
  ACTION_FAILED: "failed",
  SERVICE_ACTION_FAILED: "failed",
  CONTAINER_FAILED: "failed",
  SERVICE_CONTAINER_FAILED: "failed",
  REPAIR_FAILED: "failed",
  SERVICE_REPAIR_FAILED: "failed",
  NEW: "busy",
  CREATING: "busy",
  SERVICE_CREATING: "busy",
  STOPPING: "busy",
  SERVICE_STOPPING: "busy",
  STARTING: "busy",
  SERVICE_STARTING: "busy",
  RESTARTING: "busy",
  SERVICE_RESTARTING: "busy",
  RELOADING: "busy",
  SERVICE_RELOADING: "busy",
  DELETING: "busy",
  SERVICE_DELETING: "busy",
  UPGRADING: "busy",
  SERVICE_UPGRADING: "busy",
  REPAIRING: "busy",
  SERVICE_REPAIRING: "busy",
  MOVING_CONTAINER: "busy",
  SERVICE_MOVING_CONTAINER: "busy",
  SCALING: "busy",
  SERVICE_SCALING: "busy",
};

export function platformTone(status: ServiceStatus): ZeropsServiceTone {
  return typeof status === "string" ? SERVICE_TONE[status] : "off";
}

/** What a surface says where a platform word keeps it from concluding: "unknown · api Upgrading". */
export function unknownSaying(object: string, status: ServiceStatus | ProjectStatus): string {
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
  left: ServiceStatus | ProjectStatus | null,
  right: ServiceStatus | ProjectStatus | null,
): boolean {
  const word = (status: ServiceStatus | ProjectStatus | null) =>
    status === null || typeof status === "string" ? status : `?${status.unknown}`;
  return word(left) === word(right);
}
