/**
 * A follow setting written at a level (`PUT` of `spec/follow.md`'s routes), which HQ answers at
 * once with the level's read after the write; that answer is the level's value (`makeFollow`).
 *
 * @module data/operations/hqFollow
 */
import type { HqFollow, HqFollowLevel, HqFollowRequest } from "@t3tools/shared/hqFollow";
import type { OperationKind } from "./kind.ts";

declare module "../model.ts" {
  interface OperationIntents {
    readonly "set-follow": { readonly orgId: string; readonly at: HqFollowLevel } & HqFollowRequest;
  }
  interface OperationResults {
    readonly "set-follow": HqFollow;
  }
}

/** A write HQ may have kept without an answer, in words. */
export const FOLLOW_UNRESOLVED =
  "HQ may have kept this change. The setting shows what HQ holds once it is read again.";

export const setFollow: OperationKind<"set-follow"> = {
  kind: "set-follow",
  executor: "hq",
  reflected: (_read, _intent, receipt) => receipt.outcome.kind === "succeeded",
};
