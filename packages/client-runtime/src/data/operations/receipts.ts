/**
 * The operation family's one reducer: intent and request id recorded before the
 * request leaves, a lost answer marked uncertain, the owner's receipts admitted as they come — from
 * the answer, from a lookup by the original id, or from the owner's own stream. A receipt never
 * regresses: a settled outcome stays settled. No input here comes from a clock.
 *
 * @module data/operations/receipts
 */
import type { OperationIntent, OperationReceipt, OperationRecord, Unobservable } from "../model.ts";

/** A release HQ accepted is on its way until its rollout answers, even after its tag is listed. */
export function acceptedReleaseOf(record: OperationRecord | undefined) {
  if (record?.intent.kind !== "release" && record?.intent.kind !== "roll-back") return null;
  const receipt = record.receipt;
  if (
    receipt?.acceptance.kind !== "accepted" ||
    receipt.outcome.kind === "failed" ||
    receipt.outcome.kind === "cancelled"
  )
    return null;
  return { orgId: record.intent.orgId, appId: record.intent.appId, tag: receipt.operationId };
}

export type OperationInput =
  | {
      readonly kind: "operation-recorded";
      readonly requestId: string;
      readonly intent: OperationIntent;
      /** Handles already known for it: a request resumed after a restart. */
      readonly handles?: ReadonlyArray<string>;
      /** The effect handles the owner's facts showed just before the send. */
      readonly before?: ReadonlyArray<string>;
      /** When it was recorded for sending, by the account's clock; absent on resume. */
      readonly sentAt?: number;
    }
  /** The request went out and its answer was lost: whether the owner took it is unknown. */
  | {
      readonly kind: "operation-uncertain";
      readonly requestId: string;
      /** What the send said as its answer was lost. */
      readonly reason?: string;
    }
  /** The owner did not take the request (it never arrived, or was turned away unread). */
  | {
      readonly kind: "operation-unsent";
      readonly requestId: string;
      /** What its owner, or the door before it, said: the person reads it as said. */
      readonly reason?: string;
    }
  /** The owner could not be asked whether it took a request whose answer was lost. */
  | { readonly kind: "operation-lookup-failed"; readonly requestId: string }
  /**
   * The request was never taken (its owner holds no such id, or it was not sent) and goes out
   * again now: a new send, judged only against its own baseline. What it does not name is unknown
   * for this send, never carried over from an earlier one.
   */
  | {
      readonly kind: "operation-absent";
      readonly requestId: string;
      /** The effect handles the owner's facts showed just before this send. */
      readonly before?: ReadonlyArray<string>;
      /** When it was sent again, by the account's clock. */
      readonly sentAt?: number;
    }
  | { readonly kind: "operation-receipt"; readonly receipt: OperationReceipt }
  /** The person let go of what it stopped on; nothing about the operation itself changes. */
  | { readonly kind: "operation-dismissed"; readonly requestId: string }
  /** The owner says it can no longer observe the operation, and who must act; never a clock. */
  | {
      readonly kind: "operation-exhausted";
      readonly requestId: string;
      readonly unobservable: Unobservable;
      /** The owner's handles it reported with it (the stop it ran before it lost sight). */
      readonly handles?: ReadonlyArray<string>;
    };

/** Handles only accumulate: one the account knew is never forgotten by a later answer. */
const withHandles = (record: OperationRecord, handles: ReadonlyArray<string>): OperationRecord =>
  handles.every((handle) => record.handles.includes(handle))
    ? record
    : { ...record, handles: [...new Set([...record.handles, ...handles])] };

const settled = (receipt: OperationReceipt | null) =>
  receipt !== null && receipt.outcome.kind !== "pending";

export function reduceOperation(
  record: OperationRecord | undefined,
  input: OperationInput,
): OperationRecord | undefined {
  if (input.kind === "operation-recorded")
    return record === undefined
      ? {
          requestId: input.requestId,
          intent: input.intent,
          submission: "recorded",
          receipt: null,
          handles: input.handles ?? [],
          before: input.before ?? null,
          ...(input.sentAt === undefined ? {} : { sentAt: input.sentAt }),
          unresolved: null,
        }
      : withHandles(record, input.handles ?? []);
  if (record === undefined) return undefined;
  switch (input.kind) {
    case "operation-uncertain":
      return record.receipt === null
        ? {
            ...record,
            submission: "uncertain",
            ...(input.reason === undefined ? {} : { uncertainBecause: input.reason }),
          }
        : record;
    case "operation-unsent":
      return record.receipt === null
        ? {
            ...record,
            submission: "unsent",
            ...(input.reason === undefined ? {} : { unsentBecause: input.reason }),
          }
        : record;
    case "operation-lookup-failed":
      return record.receipt === null ? { ...record, submission: "uncertain-unasked" } : record;
    case "operation-absent": {
      if (record.receipt !== null) return record;
      const { sentAt: _earlier, ...rest } = record;
      return {
        ...rest,
        submission: "recorded",
        before: input.before ?? null,
        ...(input.sentAt === undefined ? {} : { sentAt: input.sentAt }),
      };
    }
    case "operation-receipt":
      return settled(record.receipt)
        ? record
        : {
            ...withHandles(record, input.receipt.handles),
            submission: "answered",
            receipt: input.receipt,
            unresolved: null,
          };
    case "operation-exhausted":
      return settled(record.receipt)
        ? record
        : { ...withHandles(record, input.handles ?? []), unresolved: input.unobservable };
    case "operation-dismissed":
      return record.dismissed === true ? record : { ...record, dismissed: true };
  }
}

/**
 * Where the store's `operations` index lists an operation: by its kind and its project, in the
 * order they were recorded. An intent of no project is listed nowhere. Each operation stays
 * listed: whether it is still under way is its end's to say (`operationEnd`), read from facts.
 */
export const projectOperationsKey = (kind: string, orgId: string, projectId: string) =>
  `${kind}:${orgId}/${projectId}`;

export const requestIdOf = (input: OperationInput) =>
  input.kind === "operation-receipt" ? input.receipt.requestId : input.requestId;

export const isOperationInput = (input: { readonly kind: string }): input is OperationInput =>
  input.kind.startsWith("operation-");
