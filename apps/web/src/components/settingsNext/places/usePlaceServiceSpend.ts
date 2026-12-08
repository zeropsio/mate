import { placeSpend, type PlaceSpendRead } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";

import { useAccountDataOptional, useDetailDemand, useProjection } from "~/zerops/ZeropsAccountData";

const READING = Atom.make<PlaceSpendRead>({ kind: "reading" });

/**
 * What each service of a place cost over the last 30 days (`placeSpend`), read for as long as a
 * surface showing its services is mounted.
 */
export function usePlaceServiceSpend(projectId: string | undefined): PlaceSpendRead {
  const orgId = useAccountDataOptional()?.orgId ?? null;
  useDetailDemand("placeSpend", undefined, orgId === null ? null : (projectId ?? null));
  return useProjection(
    placeSpend,
    orgId === null || projectId === undefined ? null : { orgId, projectId },
    READING,
  );
}
