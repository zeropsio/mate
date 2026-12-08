/**
 * What a change's work reads beside its own records, each answered once in the store: where its
 * application places it (its Mate's Previews, the ladder, the environments), the application's
 * next release and how far it is on its way,. The work
 * door's `workReading` reads them, as do the change's sheet and the Board through their hooks.
 *
 * @module data/projections/work/workSources
 */
import { applicationLadder } from "../../../zerops/applicationLadder.ts";
import type { ChangePlacement } from "../../../zerops/changeStatus.ts";
import type { WorkNextRelease } from "../../../zerops/work/workCard.ts";
import { releaseMeterOf } from "../../../zerops/work/releaseSteps.ts";
import { placementsScope } from "../../families/hqNavigation.ts";
import type { Projection } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { appWork } from "../appWork.ts";
import { sameValue } from "../equal.ts";
import { productionPlace } from "../place/index.ts";

/** An application, and the Mate whose changes are placed in it where a surface names one. */
export interface ChangePlacementKey {
  readonly orgId: string;
  readonly appId: string;
  readonly mateProjectId: string | undefined;
}

/**
 * Where the application places a change: HQ's Preview observations for its Mate, the ladder its
 * environments make and the environments themselves, as HQ's navigation delivers them.
 */
export const changePlacement: Projection<ChangePlacementKey, ChangePlacement> = {
  name: "changePlacement",
  keyOf: ({ orgId, appId, mateProjectId }) => JSON.stringify([orgId, appId, mateProjectId]),
  derive: (read, { orgId, appId, mateProjectId }) => {
    const environments = appEnvironments.derive(read, { orgId, appId });
    const placement =
      mateProjectId !== undefined &&
      read.members(placementsScope(orgId)).ids.includes(mateProjectId)
        ? read.fact("placement", mateProjectId)
        : undefined;
    const previews =
      placement?.kind === "known" && placement.value.appId === appId
        ? placement.value.mate?.preview
        : undefined;
    return {
      previews,
      ladder: applicationLadder(environments),
      environments: environments.environments,
    };
  },
  equals: sameValue,
};

/**
 * The application's next release as its Work answer plans it, and how far it is on its way as its
 * steps stand in Production (`releaseMeterOf`): the tag a merged change goes out in. Holds the
 * application's Work while drawn.
 */
export const nextRelease: Projection<
  { readonly orgId: string; readonly appId: string },
  WorkNextRelease
> = {
  name: "nextRelease",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, key) => {
    const release = appWork.derive(read, key).answer?.release;
    const inFlight = release?.inFlight ?? null;
    // The next release's steps in production while it is on its way: a merged change's line measures it.
    const jobs = inFlight === null ? [] : (productionPlace.derive(read, key)?.jobs ?? []);
    return { release, meter: releaseMeterOf(jobs, inFlight) };
  },
  equals: sameValue,
  demand: (_read, { appId }) => [{ family: "hqAppWork", ownerId: appId }],
};
