/**
 * A Mate's crew feed as the account's store holds a frame of it: for tests and design states of
 * the surfaces that read a crew's run through the store (`mateCrewsAtWork`, `useCrew`).
 */
import type { CrewSnapshot } from "@t3tools/contracts";

import { crewsAtWorkInDrafts } from "../../zerops/crew/crewWork.ts";
import type { ProcessCrew } from "../../zerops/work/processSteps.ts";
import { mateFeedId, mateFeedScope } from "../families/mateFeeds.ts";
import type { AccountStore } from "../store.ts";

type Delivery = Extract<Parameters<AccountStore["dispatch"]>[0], { readonly kind: "delivery" }>;

/**
 * The crew's frame `sequence` as its Mate's feeds deliver it: the shown crew's feed and the
 * crew's own by its id.
 */
export function crewFeedDelivery(
  environmentId: string,
  snapshot: CrewSnapshot,
  sequence = 1,
): Delivery {
  const keys = [{}, { crewId: snapshot.crewId }].map(
    (input) => ({ family: "mateCrew", environmentId, input }) as const,
  );
  return {
    kind: "delivery",
    via: "mate-direct",
    scopes: keys.map((key) => ({ scope: mateFeedScope(key), generation: 0 })),
    reset: false,
    removals: [],
    rows: keys.map((key) => ({
      family: "mateCrew",
      id: mateFeedId(key),
      value: { snapshot, observedAtMs: 0 },
      revision: { kind: "mate-link", sequence },
    })),
  };
}

/** The crew whose run works in Draft `number`, as its Draft's card and sheet are handed it. */
export function crewAtWorkInDraft(
  environmentId: string,
  snapshot: CrewSnapshot,
  number: number,
): ProcessCrew | undefined {
  return crewsAtWorkInDrafts([snapshot], environmentId).get(number);
}
