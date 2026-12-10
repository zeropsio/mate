/**
 * What a press came to, as every waiter on it reads it: `sending` while it is on its way and
 * followed; `refused` in its owner's words (`taken`: accepted, then not finished); `applied`
 * once its owner said it succeeded or, where its receipt names HQ deliveries, once the account
 * holds every one of them; `unconfirmed` when nothing more will be heard of it — its answer lost
 * (`taken: false`) or, accepted, its end out of sight (`taken: true`).
 * No clock decides it: the HQ client's own write bound turns a lost answer uncertain, and a link
 * or detail that stops observing ends an accepted wait (`outOfSight`).
 *
 * @module data/projections/project/pressProgress
 */
import { committedReached } from "../../operations/applied.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { operationProgress } from "../operation.ts";
import { outOfSight } from "../operationEnd.ts";

export type PressProgress =
  | { readonly stage: "sending" }
  | { readonly stage: "refused"; readonly reason: string | null; readonly taken: boolean }
  | { readonly stage: "applied" }
  | { readonly stage: "unconfirmed"; readonly taken: boolean };

const SENDING: PressProgress = { stage: "sending" };
const APPLIED: PressProgress = { stage: "applied" };
const UNSURE: PressProgress = { stage: "unconfirmed", taken: false };
const UNSEEN: PressProgress = { stage: "unconfirmed", taken: true };

export const pressProgress: Projection<
  { readonly requestId: string; readonly orgId: string },
  PressProgress
> = {
  name: "pressProgress",
  keyOf: ({ requestId, orgId }) => `${orgId}:${requestId}`,
  equals: sameValue,
  derive: (read, { requestId, orgId }) => {
    const progress = operationProgress.derive(read, requestId);
    switch (progress.stage) {
      case "unknown":
      case "submitting":
        return SENDING;
      case "unsent":
        return { stage: "refused", reason: progress.reason ?? null, taken: false };
      case "refused":
        return { stage: "refused", reason: progress.reason, taken: false };
      // Its answer lost, or its observation run out with someone else to act: it may have landed.
      case "uncertain":
      case "unresolved":
        return UNSURE;
      case "done":
        if (progress.outcome !== "succeeded")
          return { stage: "refused", reason: progress.reason ?? null, taken: true };
        break;
      default:
        break;
    }
    const record = read.operation(requestId);
    const receipt = record?.receipt ?? null;
    if (record === undefined || receipt === null || receipt.acceptance.kind !== "accepted")
      return SENDING;
    const { committed } = receipt.acceptance;
    const applied =
      committed === undefined
        ? progress.stage === "done"
        : committedReached(read, orgId, committed);
    if (applied) return APPLIED;
    return outOfSight(read, record, receipt, orgId) ? UNSEEN : SENDING;
  },
};
