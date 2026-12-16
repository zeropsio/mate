/**
 * The release that waits in each application, as the menu's release mark tells it: the next
 * release the reader may make now, and a first release only where the doors offer the reader Put
 * it live, read from the same rule the doors read (`applicationEnvironments`).
 *
 * @module data/projections/project/releaseWaits
 */
import { environmentOffersOf } from "../../../zerops/addEnvironment.ts";
import {
  applicationEnvironments,
  type GroupEnvironmentTier,
  type ProductionOffer,
} from "../../../zerops/groupEnvironments.ts";
import type { DetailDemand } from "../../demand.ts";
import { hqAppsScope } from "../../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { sameValue } from "../equal.ts";
import { hqAppDetail, recipeOfDetail } from "../hqAppDetail.ts";
import { placedInApplication } from "../hqNavigation.ts";
import { offersOfProject } from "./projectOffers.ts";
import { releaseOfProject, releaseWaitsOf, type ReleaseWaits } from "./projectRelease.ts";

const PLACED_TIER: Readonly<Record<string, GroupEnvironmentTier>> = {
  stage: "stage",
  devstage: "stage",
  production: "production",
};

/**
 * Production's slot offer (`ProductionOffer`) from what the store holds of the application: HQ's
 * environments and its outside production, the projects HQ places in it, production's setup file
 * from its detail, and HQ's offers to the reader with its Put it live verdict.
 */
function productionOfferOf(read: ProjectionReads, orgId: string, appId: string): ProductionOffer {
  const app = read.fact("hqApp", appId);
  if (app.kind !== "known") return { kind: "none" };
  const { environments, outside } = read.derived(appEnvironments, { orgId, appId });
  const recipe = recipeOfDetail(read.derived(hqAppDetail, { orgId, appId }).recipes);
  return applicationEnvironments({
    environments: environments ?? [],
    listed: placedInApplication(read, orgId, appId, app.value).flatMap(({ projectId, kind }) => {
      const tier = PLACED_TIER[kind];
      return tier === undefined ? [] : [{ id: projectId, tier }];
    }),
    devstages: [],
    pending: [],
    recipeRead: recipe !== undefined,
    recipeTiers: recipe?.tiers ?? [],
    offered: environmentOffersOf(read.derived(offersOfProject, { orgId, appId }).app),
    productionOutside: outside !== undefined,
  }).production;
}

/**
 * A first release waits on the mark only where the doors offer the reader Put it live
 * (`ProductionOffer` `offered`: HQ's verdict, production's setup file read), so the mark never
 * opens a sheet that offers nothing; any other release as it waits.
 */
export function firstReleaseWaits(
  waits: ReleaseWaits | undefined,
  production: ProductionOffer,
): ReleaseWaits | undefined {
  return waits?.first === true && production.kind !== "offered" ? undefined : waits;
}

/** Each application of the organization with the release that waits in it, before the doors decide. */
const releasesWaiting = (read: ProjectionReads, orgId: string) =>
  read.members(hqAppsScope(orgId)).ids.flatMap((appId) => {
    const waits = releaseWaitsOf(read.derived(releaseOfProject, { orgId, appId }));
    return waits === undefined ? [] : [[appId, waits] as const];
  });

/**
 * View: the organization's applications whose release waits (`releaseWaitsOf`), a first one where
 * the doors offer Put it live (`firstReleaseWaits`), each with what waits — what the menu's release
 * mark says. Demand: navigation, and the detail of each application whose first release waits,
 * which holds production's setup file (key: the organization).
 */
export const waitingReleases: Projection<string, ReadonlyArray<readonly [string, ReleaseWaits]>> = {
  name: "waitingReleases",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    releasesWaiting(read, orgId).flatMap(([appId, waits]) => {
      const shown =
        waits.first === true
          ? firstReleaseWaits(waits, productionOfferOf(read, orgId, appId))
          : waits;
      return shown === undefined ? [] : [[appId, shown] as const];
    }),
  equals: sameValue,
  demand: (read, orgId): ReadonlyArray<DetailDemand> =>
    releasesWaiting(read, orgId).flatMap(([appId, waits]) =>
      waits.first === true ? [{ family: "hqAppDetail", ownerId: appId }] : [],
    ),
};
