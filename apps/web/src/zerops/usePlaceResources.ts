import { placeServices, type PlaceResources } from "@t3tools/client-runtime/data/projections/place";
import { Atom } from "effect/reactivity";

import { useAccountDataOptional, useProjection } from "./ZeropsAccountData";

const NO_RESOURCES = Atom.make<PlaceResources | undefined>(undefined);

/**
 * A Stage's or Production's services and their use while a surface shows them (`placeServices`,
 * which holds the project's current use while it is drawn).
 */
export function usePlaceResources(projectId: string | undefined): PlaceResources | undefined {
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? null;
  const project = orgId === null || projectId === undefined ? null : { orgId, projectId };
  return useProjection(
    placeServices,
    project === null ? null : { ...project, viewer: account?.viewer },
    NO_RESOURCES,
  );
}
