/**
 * Where an application's newest release stands in its Production, by HQ's word on it in navigation
 * (`ReleaseRollout.standing`), keyed by application: the one answer the Board's wait, the project's
 * failed pill and Needs you read.
 *
 * @module data/projections/place/productionRollout
 */
import { standingWordOf, type ReleaseStandingWord } from "../../../zerops/release.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { knownAppDeploys } from "../../families/hqNavigation.ts";

/** An application's newest release HQ delivered to its Production. */
interface ProductionRollout {
  readonly tag: string;
  /** Where it stands; absent where HQ does not say. */
  readonly standing?: ReleaseStandingWord | undefined;
  /** The Zerops user who made it, as HQ names them. */
  readonly requestedBy: string;
}

export const productionRollout: Projection<string, ProductionRollout | undefined> = {
  name: "productionRollout",
  keyOf: (appId) => appId,
  derive: (read, appId) => {
    for (const environment of knownAppDeploys(read, appId)?.environments ?? []) {
      if (environment.tier !== "production" || !("release" in environment)) continue;
      const { release } = environment;
      if (release == null) continue;
      return {
        tag: release.tag,
        ...(release.standing === undefined ? {} : { standing: standingWordOf(release.standing) }),
        requestedBy: release.requestedBy,
      };
    }
    return undefined;
  },
  equals: sameValue,
};

/** Whether the release ended without going live, as far as HQ can tell. */
export const rolloutFailed = (rollout: ProductionRollout | undefined): boolean =>
  rollout?.standing === "failed" ||
  rollout?.standing === "refused" ||
  rollout?.standing === "not_known";
