/**
 * A level's follow settings as a screen reads them, with where this account's last write at that
 * level stands.
 */
import type { HqFollow } from "@t3tools/shared/hqFollow";
import { followId, followScope, type FollowKey } from "../families/hqFollow.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { actionOf, type AutomationAction } from "./hqAutomation.ts";
import { FOLLOW_UNRESOLVED } from "../operations/hqFollow.ts";

export interface FollowRead {
  readonly follow:
    | { readonly state: "unread" | "reading" | "withheld" }
    | {
        readonly state: "known";
        readonly follow: HqFollow;
        /** Its last read failed: what is shown is what HQ said before. */
        readonly stale: boolean;
      }
    | { readonly state: "failed"; readonly words: string };
  readonly action: AutomationAction<"save">;
}

export const followSettings: Projection<FollowKey, FollowRead> = {
  name: "followSettings",
  keyOf: followId,
  derive: (read, key) => {
    const fact = read.fact("hqFollow", followId(key));
    const stream = read.stream(followScope(key));
    const follow: FollowRead["follow"] =
      fact.kind === "known"
        ? { state: "known", follow: fact.value, stale: stream.fault !== null }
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
    const request = read.fact("hqFollowRequest", followId(key));
    if (request.kind !== "known") return { follow, action: { kind: "idle" } };
    return {
      follow,
      action: actionOf(read.operation(request.value.requestId), () => "save", FOLLOW_UNRESOLVED),
    };
  },
  equals: sameValue,
};
