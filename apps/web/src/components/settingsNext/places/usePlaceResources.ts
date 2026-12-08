import {
  EMPTY_PROJECT_TOPOLOGY_SNAPSHOT,
  inventoryTopology,
  usageOwnerOf,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountDataOptional, useDetailDemand, useProjection } from "~/zerops/ZeropsAccountData";

import { placeResources } from "./places.logic";

const NO_TOPOLOGY = Atom.make(EMPTY_PROJECT_TOPOLOGY_SNAPSHOT);

/**
 * A place's resources while a surface shows them: its project's topology, the same projection a
 * Mate's computer reads, with the project's current use demanded for as long as it is mounted.
 */
export function usePlaceResources(projectId: string | undefined) {
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? null;
  const owner = orgId === null || projectId === undefined ? null : usageOwnerOf(orgId, projectId);
  useDetailDemand("usage", undefined, owner);
  const snapshot = useProjection(
    inventoryTopology,
    orgId === null || projectId === undefined
      ? null
      : { orgId, projectId, viewer: account?.viewer },
    NO_TOPOLOGY,
  );
  return useMemo(() => placeResources(snapshot), [snapshot]);
}
