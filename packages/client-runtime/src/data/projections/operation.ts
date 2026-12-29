/**
 * Where one operation stands, as the person sees it: accepted by its owner, then
 * reflected in the scope it changes, then done — the end only as the owner says it. A lost answer
 * is shown as uncertain while the owner is asked; an observation that ran out is unresolved, with
 * who must act next, never a failure nobody reported.
 *
 * @module data/projections/operation
 */
import type { OperationProgress } from "../../zerops/operationProgress.ts";
import type { RegisteredOperationKind } from "../operations/kind.ts";
import { OPERATION_KINDS, operationKind } from "../operations/kinds.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

/**
 * Progress over a registry of operation kinds: the account's, or a test's own.
 */
export const operationProgressOf = (
  kinds: ReadonlyArray<RegisteredOperationKind>,
): Projection<string, OperationProgress> => ({
  name: "operationProgress",
  keyOf: (requestId) => requestId,
  equals: sameValue,
  derive: (read, requestId) => {
    const record = read.operation(requestId);
    if (record === undefined) return { stage: "unknown" };
    const { receipt } = record;
    if (receipt !== null && receipt.outcome.kind !== "pending") {
      const kind = operationKind(kinds, record.intent);
      // Done by the owner's word, shown once its scope holds the write where the kind waits on it.
      if (
        receipt.outcome.kind === "succeeded" &&
        kind.endsReflected === true &&
        record.shown !== true &&
        !kind.reflected(read, record.intent, receipt)
      )
        return { stage: "accepted", operationId: receipt.operationId };
      return { stage: "done", operationId: receipt.operationId, outcome: receipt.outcome.kind };
    }
    if (receipt === null && record.unresolved !== null)
      return { stage: "unresolved", operationId: null, ...record.unresolved };
    if (receipt === null)
      switch (record.submission) {
        case "unsent":
          return {
            stage: "unsent",
            next: "send-again",
            ...(record.unsentBecause === undefined ? {} : { reason: record.unsentBecause }),
          };
        case "uncertain":
          return { stage: "uncertain", next: "asking-owner" };
        case "uncertain-unasked":
          return { stage: "uncertain", next: "ask-owner-again" };
        default:
          return { stage: "submitting" };
      }
    if (receipt.acceptance.kind === "refused") {
      const { reason, code, change, problems, recipe, writeNotSent } = receipt.acceptance;
      return {
        stage: "refused",
        reason,
        ...(problems === undefined ? {} : { problems }),
        ...(code === undefined ? {} : { code }),
        ...(change === undefined ? {} : { change }),
        ...(recipe === undefined ? {} : { recipe }),
        ...(writeNotSent === true ? { notSent: true as const } : {}),
      };
    }
    const kind = operationKind(kinds, record.intent);
    // The owner's facts may say the end before — or instead of — its receipt.
    const settled = kind.settledBy?.(read, record.intent, receipt) ?? null;
    if (settled?.kind === "unresolved") {
      const { kind: _settled, ...unresolved } = settled;
      return { stage: "unresolved", operationId: receipt.operationId, ...unresolved };
    }
    if (settled !== null)
      return settled.kind === "failed"
        ? {
            stage: "done",
            operationId: receipt.operationId,
            outcome: "failed",
            reason: settled.reason,
            ...(settled.code === undefined ? {} : { code: settled.code }),
          }
        : { stage: "done", operationId: receipt.operationId, outcome: "succeeded" };
    // The owner's facts said no end yet; an owner that can no longer observe it leaves it open.
    if (record.unresolved !== null)
      return {
        stage: "unresolved",
        operationId: receipt.operationId,
        ...record.unresolved,
      };
    return {
      stage: kind.reflected(read, record.intent, receipt) ? "reflected" : "accepted",
      operationId: receipt.operationId,
    };
  },
});

export const operationProgress = operationProgressOf(OPERATION_KINDS);
