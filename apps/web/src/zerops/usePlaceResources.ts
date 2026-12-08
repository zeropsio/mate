import {
  placeServices,
  placeUsageDemand,
  type PlaceResources,
} from "@t3tools/client-runtime/data/projections/place";
import { Atom } from "effect/reactivity";

import { useAccountDataOptional, useDetailDemand, useProjection } from "./ZeropsAccountData";

const NO_RESOURCES = Atom.make<PlaceResources | undefined>(undefined);
const NO_DEMAND = Atom.make<string | null>(null);

/**
 * A Stage's or Production's services and their use while a surface shows them (`placeServices`),
 * with the project's current use demanded for as long as it is mounted (`placeUsageDemand`).
 */
export function usePlaceResources(projectId: string | undefined): PlaceResources | undefined {
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? null;
  const project = orgId === null || projectId === undefined ? null : { orgId, projectId };
  useDetailDemand("usage", undefined, useProjection(placeUsageDemand, project, NO_DEMAND));
  return useProjection(
    placeServices,
    project === null ? null : { ...project, viewer: account?.viewer },
    NO_RESOURCES,
  );
}
