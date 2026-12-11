/**
 * An application's Production as a Zerops place, apart from the place door so the projections the
 * door itself reads (`releasesEnded`) read it without a cycle.
 *
 * @module data/projections/place/productionPlace
 */
import type { CanonicalHqEnvironment } from "../../../zerops/hq/environments.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { sameValue } from "../equal.ts";

/** An application's HQ environments that are Zerops projects, in HQ's order. */
export function zeropsEnvironments(read: ProjectionReads, orgId: string, appId: string) {
  return (read.derived(appEnvironments, { orgId, appId }).environments ?? []).filter(
    (environment): environment is CanonicalHqEnvironment => environment.target.kind === "zerops",
  );
}

/**
 * `project.production` as a Zerops place · the application's HQ environments · the environment
 * HQ names the application's Production, with its jobs and rollout, where it is a Zerops project;
 * none while HQ has not said, and where Production is elsewhere or absent.
 */
export const productionPlaceOf: Projection<
  { readonly orgId: string; readonly appId: string },
  CanonicalHqEnvironment | undefined
> = {
  name: "productionPlace",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) =>
    zeropsEnvironments(read, orgId, appId).find(({ tier }) => tier === "production"),
  equals: sameValue,
};
