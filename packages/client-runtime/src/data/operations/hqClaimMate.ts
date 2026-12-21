/**
 * A person claims a Mate whose state names no owner, at their own press that starts signing in
 * its agent (`POST /api/mates/:projectId/owner`, zeropsio/mate-hq `spec/sign-in.md`, Claiming a
 * Mate). It is the only way a person's own act makes them a Mate's owner: nothing a Mate reports
 * names one. HQ answers at once and changes nothing on a repeat, so HQ's answer is the write's end;
 * a refusal (another owner, a Read-only role) leaves the owner as it is and the sign-in goes on.
 *
 * @module data/operations/hqClaimMate
 */
import type { OperationReceipt } from "../model.ts";
import type { OperationKind } from "./kind.ts";

declare module "../model.ts" {
  interface OperationIntents {
    readonly "claim-mate": { readonly orgId: string; readonly projectId: string };
  }
  interface OperationResults {
    readonly "claim-mate": { readonly ownerUserId: string };
  }
}

export const claimMate: OperationKind<"claim-mate"> = {
  kind: "claim-mate",
  executor: "hq",
  // HQ's answer is the write's end; the Mate's state then names the owner by HQ's next read.
  reflected: (_read, _intent, receipt: OperationReceipt) => receipt.outcome.kind === "succeeded",
};
