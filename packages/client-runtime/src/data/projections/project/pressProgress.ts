/**
 * What a press came to, as every waiter on it reads it: `sending` while it is on its way and
 * followed; `refused` in its owner's words (`taken`: accepted, then not finished); `applied`
 * once the account holds every HQ delivery its receipt names or, where it names none, once its
 * owner said it succeeded while still in sight; `unconfirmed` when nothing more will be heard of it
 * — its answer lost and not found again (`taken: false`) or, accepted, out of sight before the account shows it
 * (`taken: true`).
 * No clock decides it: the HQ client's own write bound turns a lost answer uncertain, and a link
 * or detail that stops observing ends an accepted wait (`outOfSight`).
 *
 * @module data/projections/project/pressProgress
 */
import { committedReached } from "../../operations/applied.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { operationProgress } from "../operation.ts";
import { outOfSight } from "../../operations/standing.ts";

export type PressProgress =
  | { readonly stage: "sending" }
  | { readonly stage: "refused"; readonly reason: string | null; readonly taken: boolean }
  | { readonly stage: "applied" }
  | {
      readonly stage: "unconfirmed";
      readonly taken: boolean;
      /** Its observation ran out (unresolved): what HQ says to do next, if anything. */
      readonly next?: string | null;
    };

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
    const progress = read.derived(operationProgress, requestId);
    switch (progress.stage) {
      case "unknown":
      case "submitting":
        return SENDING;
      case "unsent":
        return { stage: "refused", reason: progress.reason ?? null, taken: false };
      case "refused":
        return { stage: "refused", reason: progress.reason, taken: false };
      // Its answer lost, or its observation run out with someone else to act: it may have landed.
      // While Mate still asks by itself, it is on its way.
      case "uncertain":
        return progress.next === "asking-owner" ? SENDING : UNSURE;
      case "unresolved":
        return { ...UNSURE, next: progress.nextAction ?? progress.reason ?? null };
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
    // Every delivery it names is held: what it changed is in the account, whatever the link does.
    if (committed !== undefined && committedReached(read, orgId, committed)) return APPLIED;
    // Out of sight before the account could show it — a done press whose receipt names no
    // deliveries included — so nothing waiting to see it stays on its way.
    if (outOfSight(read, record, receipt, orgId)) return UNSEEN;
    return committed === undefined && progress.stage === "done" ? APPLIED : SENDING;
  },
};
