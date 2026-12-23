/**
 * The organization's tier tags kept (`PUT /api/org/tier-tags`), which HQ answers at once with the
 * setting as kept; that answer is the setting's value (`makeTierTags`).
 *
 * @module data/operations/hqTierTags
 */
import type { HqTierTags, HqTierTagsRequest } from "@t3tools/shared/hqTierTags";
import type { OperationKind } from "./kind.ts";

declare module "../model.ts" {
  interface OperationIntents {
    readonly "set-tier-tags": { readonly orgId: string } & HqTierTagsRequest;
  }
  interface OperationResults {
    readonly "set-tier-tags": HqTierTags;
  }
}

/** A write HQ may have kept without an answer, in words. */
export const TIER_TAGS_UNRESOLVED =
  "This change may have been saved. The setting shows how it stands once it is read again.";

export const setTierTags: OperationKind<"set-tier-tags"> = {
  kind: "set-tier-tags",
  executor: "hq",
  reflected: (_read, _intent, receipt) => receipt.outcome.kind === "succeeded",
};
