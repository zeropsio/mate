/**
 * Where a person's act stands, as every surface that draws it reads it: the one source of an act's
 * state (design-system §9). Derived from its attempt's operation record through `pressProgress`;
 * no surface keeps a "working" of its own. Ready and held are the offer's, read beside it.
 *
 * `end` is how the act ends: `answer`, on its owner's typed answer (a Preview build's Stop says
 * stopped, or that it had already ended); `applied`, once the account holds what the answer names;
 * `settled`, on the owner's later fact for this very attempt (a Merge's own attempt merged or
 * refused), never on what the account shows of another.
 * No clock decides it: elapsed time is only the surface's words (`sinceMs`).
 *
 * @module data/projections/act
 */
import { engineResendId, engineSteerMissed } from "@t3tools/shared/engineItems";

import type { OperationProgress } from "../../zerops/operationProgress.ts";
import type { OperationReceipt, OperationResults } from "../model.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { operationProgress } from "./operation.ts";
import { pressProgress } from "./project/pressProgress.ts";

export type ActEnd = "answer" | "applied" | "settled";

export type ActState =
  /** Sent, or on its way: `sinceMs` when it was recorded, by the account's clock. */
  | { readonly stage: "working"; readonly sinceMs: number | null }
  /** Its answer lost, or out of sight: what the owner says to do next, if anything. */
  | { readonly stage: "unconfirmed"; readonly taken: boolean; readonly next: string | null }
  /**
   * Refused, or taken and failed: the owner's code and words. `unsent`: it never reached its owner
   * (no answer came), so nothing was refused and it may be pressed again.
   */
  | {
      readonly stage: "failed";
      readonly code: string | null;
      readonly reason: string | null;
      /** The change the refusal waits on, by its number, where the owner named one. */
      readonly change?: number;
      readonly taken: boolean;
      readonly unsent?: true;
    }
  /** Ended as it should: the owner's typed answer, where it gave one. */
  | { readonly stage: "done"; readonly result: unknown };

export const actState: Projection<
  { readonly requestId: string; readonly orgId: string; readonly end: ActEnd },
  ActState
> = {
  name: "actState",
  keyOf: ({ requestId, orgId, end }) => `${orgId}:${requestId}:${end}`,
  equals: sameValue,
  derive: (read, { requestId, orgId, end }) => {
    const record = read.operation(requestId);
    const progress = read.derived(operationProgress, requestId);
    const acceptance = record?.receipt?.acceptance;
    const failedEnd = progress.stage === "done" && progress.outcome !== "succeeded";
    if (end === "settled") return settledAct(progress, record?.sentAt ?? null, acceptance);
    // Its answer is its end: accepted, it is done, whatever the account shows yet.
    if (end === "answer" && acceptance?.kind === "accepted" && !failedEnd)
      return { stage: "done", result: acceptance.result ?? null };
    const press = read.derived(pressProgress, { requestId, orgId });
    switch (press.stage) {
      case "refused":
        return {
          stage: "failed",
          code: progress.stage === "refused" ? (progress.code ?? null) : null,
          reason: press.reason,
          ...(progress.stage === "refused" && progress.change !== undefined
            ? { change: progress.change }
            : {}),
          taken: press.taken,
        };
      case "unconfirmed":
        return { stage: "unconfirmed", taken: press.taken, next: press.next ?? null };
      case "applied":
        return {
          stage: "done",
          result: acceptance?.kind === "accepted" ? (acceptance.result ?? null) : null,
        };
      case "sending":
        return { stage: "working", sinceMs: record?.sentAt ?? null };
    }
  },
};

const LOST: ActState = { stage: "unconfirmed", taken: false, next: null };

/** An act that ends on its attempt's own settlement: working until the owner's facts say it. */
function settledAct(
  progress: OperationProgress,
  sinceMs: number | null,
  acceptance: OperationReceipt["acceptance"] | undefined,
): ActState {
  switch (progress.stage) {
    case "unknown":
    case "submitting":
    case "accepted":
    case "reflected":
      return { stage: "working", sinceMs };
    case "unsent":
      return {
        stage: "failed",
        code: null,
        reason: progress.reason ?? null,
        taken: false,
        unsent: true,
      };
    case "refused":
      return {
        stage: "failed",
        code: progress.code ?? null,
        reason: progress.reason,
        taken: false,
      };
    // Mate still asks by itself: nothing is the person's to check yet.
    case "uncertain":
      return progress.next === "asking-owner" ? { stage: "working", sinceMs } : LOST;
    case "unresolved":
      return {
        stage: "unconfirmed",
        taken: progress.operationId !== null,
        next: progress.reason ?? progress.nextAction ?? null,
      };
    case "done":
      return progress.outcome === "succeeded"
        ? {
            stage: "done",
            result: acceptance?.kind === "accepted" ? (acceptance.result ?? null) : null,
          }
        : {
            stage: "failed",
            code: progress.code ?? null,
            reason: progress.reason ?? null,
            taken: true,
          };
  }
}

/**
 * Where a person's act on a Mate's conversation stands (a send, an answer, an approval), by the
 * engine command id its press made: `null` until the engine operation is recorded (the press is
 * still waiting for the Mate). Refused in the engine's code and words; a lost answer the engine
 * could not settle is unconfirmed, never failed; a steer the run no longer took follows its resend.
 */
export const mateActState: Projection<string, ActState | null> = {
  name: "mateActState",
  keyOf: (commandId) => commandId,
  equals: sameValue,
  derive: (read, commandId) => {
    const record = read.operation(commandId);
    if (record === undefined) return null;
    const progress = read.derived(operationProgress, commandId);
    if (progress.stage === "refused" && engineSteerMissed(progress.code)) {
      const resent = engineResendId(commandId);
      if (read.operation(resent) !== undefined) return read.derived(mateActState, resent);
    }
    switch (progress.stage) {
      case "unknown":
      case "submitting":
      case "accepted":
      case "reflected":
        return { stage: "working", sinceMs: record.sentAt ?? null };
      case "unsent":
        return { stage: "failed", code: null, reason: progress.reason ?? null, taken: false };
      case "refused":
        return {
          stage: "failed",
          code: progress.code ?? null,
          reason: progress.reason,
          taken: false,
        };
      case "uncertain":
        return progress.next === "asking-owner"
          ? { stage: "working", sinceMs: record.sentAt ?? null }
          : LOST;
      case "unresolved":
        return { stage: "unconfirmed", taken: false, next: progress.nextAction ?? null };
      case "done": {
        const acceptance = record.receipt?.acceptance;
        return progress.outcome === "succeeded"
          ? {
              stage: "done",
              result: acceptance?.kind === "accepted" ? (acceptance.result ?? null) : null,
            }
          : {
              stage: "failed",
              code: progress.code ?? null,
              reason: progress.reason ?? null,
              taken: true,
            };
      }
    }
  },
};

/** HQ's answer to a Stage's Update it took; none while its press stands otherwise. */
export const stageUpdateAnswer = (state: ActState | null) =>
  state?.stage === "done"
    ? (state.result as OperationResults["update-stage"] | null)?.deploys
    : undefined;
