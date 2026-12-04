import { placeAddresses, type GroupFlowAddress } from "@t3tools/client-runtime/zerops";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useMemo } from "react";

import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";

/**
 * The addresses a place already answers at, one per service (`placeAddresses`). Reads the
 * account's held listing.
 */
export function usePlaceAddresses(projectId: string | undefined): ReadonlyArray<GroupFlowAddress> {
  const { listing } = useZeropsCandidates();
  return useMemo(() => {
    if (projectId === undefined) return NO_ADDRESSES;
    const row = heldCandidates(listing).rows.find((entry) => entry.project.id === projectId);
    return placeAddresses(row?.routes ?? []);
  }, [listing, projectId]);
}
const NO_ADDRESSES: ReadonlyArray<GroupFlowAddress> = [];
