/**
 * What is underway on an object, in one closed set of display words (Underway, HQ's vocabulary): a
 * read of the owner's record, never a second lifecycle. Each owner's record has one adapter here,
 * total over its words; what a person may press stays its owner's answer.
 *
 * Pure: no network, no clock.
 *
 * @module zerops/underway
 */
import { platformWord, type ProcessStatus } from "./platformStatus.ts";
import type { ProcessValue } from "./projectProcesses.ts";

export type UnderwayState =
  /** Sent from this tab, its owner's record not read yet. */
  | "asking"
  | "running"
  | "waiting_for_person"
  | "waiting_for_platform"
  | "stopping"
  | "done"
  | "failed"
  | "cancelled"
  /** The owner cannot say, or said a word this build does not know: neither running nor ended. */
  | "unknown";

export interface Underway {
  readonly owner: "hq" | "zerops" | "mate";
  /** The owner's id of it: a process's; a press's request id until its process is known. */
  readonly id: string;
  /** Zerops' own action (`stack.restart`). */
  readonly verb: string;
  readonly state: UnderwayState;
  /** The owner's acceptance, ISO; none before it. */
  readonly since?: string;
  /** Why it ended otherwise than asked, or why nobody can say: the owner's words. */
  readonly failure?: string;
}

const PROCESS_STATES = {
  PENDING: "waiting_for_platform",
  RUNNING: "running",
  ROLLBACKING: "running",
  CANCELING: "stopping",
  FINISHED: "done",
  FAILED: "failed",
  CANCELED: "cancelled",
} as const satisfies Record<Extract<ProcessStatus, string>, UnderwayState>;

export const processUnderwayState = (status: ProcessStatus): UnderwayState =>
  typeof status === "string" ? PROCESS_STATES[status] : "unknown";

export function underwayOfProcess(process: ProcessValue): Underway {
  const state = processUnderwayState(process.status);
  return {
    owner: "zerops",
    id: process.id,
    verb: process.actionName,
    state,
    since: process.created,
    ...(state === "failed" || state === "cancelled"
      ? {
          failure:
            process.failReason ??
            process.error?.message ??
            `Zerops says it ended ${platformWord(process.status)}.`,
        }
      : {}),
  };
}

const HOLDS: ReadonlySet<UnderwayState> = new Set([
  "asking",
  "running",
  "waiting_for_platform",
  "stopping",
]);

/** It has not ended: the same press on the same object waits for it. */
export const isUnderway = (underway: Underway | undefined): boolean =>
  underway !== undefined && HOLDS.has(underway.state);
