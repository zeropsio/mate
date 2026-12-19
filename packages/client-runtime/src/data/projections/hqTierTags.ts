/**
 * The organization's tier tags as a screen reads them, with where this account's last write of them
 * stands.
 */
import type { HqTierTags } from "@t3tools/shared/hqTierTags";
import { tierTagsId, tierTagsScope, type TierTagsKey } from "../families/hqTierTags.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { actionOf, type AutomationAction } from "./hqAutomation.ts";
import { TIER_TAGS_UNRESOLVED } from "../operations/hqTierTags.ts";

export interface OrgTierTagsRead {
  readonly tags:
    | { readonly state: "unread" | "reading" | "withheld" }
    | {
        readonly state: "known";
        readonly tags: HqTierTags;
        /** Its last read failed: what is shown is what HQ said before. */
        readonly stale: boolean;
      }
    | { readonly state: "failed"; readonly words: string };
  readonly action: AutomationAction<"save">;
}

export const orgTierTags: Projection<TierTagsKey, OrgTierTagsRead> = {
  name: "orgTierTags",
  keyOf: tierTagsId,
  derive: (read, key) => {
    const fact = read.fact("hqTierTags", tierTagsId(key));
    const stream = read.stream(tierTagsScope(key));
    const tags: OrgTierTagsRead["tags"] =
      fact.kind === "known"
        ? { state: "known", tags: fact.value, stale: stream.fault !== null }
        : fact.kind === "withheld"
          ? { state: "withheld" }
          : stream.fault !== null
            ? { state: "failed", words: stream.fault.message }
            : {
                state:
                  stream.phase === "baselining" || stream.phase === "connecting"
                    ? "reading"
                    : "unread",
              };
    // This account's own record of its last write: one never published is none made here.
    const request = read.fact("hqTierTagsRequest", tierTagsId(key));
    if (request.kind !== "known") return { tags, action: { kind: "idle" } };
    return {
      tags,
      action: actionOf(read.operation(request.value.requestId), () => "save", TIER_TAGS_UNRESOLVED),
    };
  },
  equals: sameValue,
};
