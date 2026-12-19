/**
 * Where an application's newest release stands in its Production, by HQ's word in each production
 * environment (`zerops/productionRollout`), keyed by application: the one answer the Board's wait,
 * the project's failed pill and Needs you read.
 *
 * @module data/projections/place/productionRollout
 */
import { productionRolloutOf, type ProductionRollout } from "../../../zerops/productionRollout.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { knownAppDeploys } from "../../families/hqNavigation.ts";

export const productionRollout: Projection<string, ProductionRollout | undefined> = {
  name: "productionRollout",
  keyOf: (appId) => appId,
  derive: (read, appId) => {
    const deploys = knownAppDeploys(read, appId);
    if (deploys === undefined) return undefined;
    return productionRolloutOf(
      (deploys.environments ?? []).flatMap((environment) =>
        environment.tier === "production" && "release" in environment ? [environment.release] : [],
      ),
    );
  },
  equals: sameValue,
};

/** Whether the release ended without all of it going live: failed, or refused. */
export const rolloutFailed = (rollout: ProductionRollout | undefined): boolean =>
  rollout?.state === "failed" || rollout?.state === "refused";
