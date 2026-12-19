import type { ZeropsOrganization } from "../../zerops/api/account.ts";
import type { LandedRelease } from "../../zerops/changeHistory.ts";
import type { ReleaseEndedEvent } from "../../zerops/projectFlow.ts";
import {
  releaseCreationsFailed,
  releaseEndedEvents,
  landedReleases,
} from "../../zerops/releaseEnded.ts";
import { releaseFailure } from "../../zerops/releaseFacts.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { productionPlaceOf } from "./place/productionPlace.ts";
import { projectFlow } from "./projectFlow.ts";

/** An application as the viewer may see its places. */
export interface ReleasesEndedKey {
  readonly orgId: string;
  readonly appId: string;
  readonly viewer: ZeropsOrganization | undefined;
}

const NO_ENDS: ReadonlyArray<ReleaseEndedEvent> = [];

/**
 * How the application's production releases ended, oldest first (`releaseEndedEvents`): read from
 * its flow's releases and production's jobs as HQ lists them, so a reload says the same; none
 * until HQ answered its releases.
 */
export const releasesEnded: Projection<ReleasesEndedKey, ReadonlyArray<ReleaseEndedEvent>> = {
  name: "releasesEnded",
  keyOf: ({ orgId, appId, viewer }) => JSON.stringify([orgId, appId, viewer]),
  derive: (read, { orgId, appId, viewer }) => {
    // The releases do not read HQ's address: only the flow's change links do.
    const flow = read.derived(projectFlow, { orgId, appId, hqAddress: undefined, viewer });
    if (flow?.releasesRead !== "answered") return NO_ENDS;
    const production = read.derived(productionPlaceOf, { orgId, appId });
    const reads = { environmentInputs: flow.environmentInputs, stalled: flow.release.stalled };
    return releaseEndedEvents({
      releases: flow.releases,
      failureOf: (release) => releaseFailure(release, reads),
      creations: releaseCreationsFailed(production?.jobs ?? []),
      jobs: production?.jobs,
      rollout: production?.release,
    });
  },
  equals: sameValue,
};

const NONE_LANDED: ReadonlyArray<LandedRelease> = [];

/**
 * The application's releases that landed in Production, oldest first, with what each took live and
 * took out (`releasesLanded`): what a change's history in Production is read from
 * (`changeReleaseHistory`); none until HQ answered its releases.
 */
export const releasesLanded: Projection<ReleasesEndedKey, ReadonlyArray<LandedRelease>> = {
  name: "releasesLanded",
  keyOf: ({ orgId, appId, viewer }) => JSON.stringify([orgId, appId, viewer]),
  derive: (read, key) => {
    const flow = read.derived(projectFlow, { ...key, hqAddress: undefined });
    if (flow?.releasesRead !== "answered") return NONE_LANDED;
    const landed = landedReleases(flow.releases, read.derived(releasesEnded, key));
    return landed.length === 0 ? NONE_LANDED : landed;
  },
  equals: sameValue,
};
