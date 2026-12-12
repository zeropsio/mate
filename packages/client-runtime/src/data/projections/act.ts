/**
 * Where a person's act stands, as every surface that draws it reads it: the one source of an act's
 * state (design-system §9). Derived from its attempt's operation record through `pressProgress`;
 * no surface keeps a "working" of its own. Ready and held are the offer's, read beside it.
 *
 * `end` is how the act ends: `answer`, on its owner's typed answer (a Preview build's Stop says
 * stopped, or that it had already ended); `applied`, once the account holds what the answer names.
 * No clock decides it: elapsed time is only the surface's words (`sinceMs`).
 *
 * @module data/projections/act
 */
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { operationProgress } from "./operation.ts";
import { pressProgress } from "./project/pressProgress.ts";

export type ActEnd = "answer" | "applied";

export type ActState =
  /** Sent, or on its way: `sinceMs` when it was recorded, by the account's clock. */
  | { readonly stage: "working"; readonly sinceMs: number | null }
  /** Its answer lost, or out of sight: what the owner says to do next, if anything. */
  | { readonly stage: "unconfirmed"; readonly taken: boolean; readonly next: string | null }
  /** Refused, or taken and failed: the owner's code and words. */
  | {
      readonly stage: "failed";
      readonly code: string | null;
      readonly reason: string | null;
      readonly taken: boolean;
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
