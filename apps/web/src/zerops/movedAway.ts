/**
 * What this organization's structure says of the projects another organization has now, for the
 * surfaces: what is still here to give access to, and whether the reader may remove a moved place.
 */
import { useAtomValue } from "@effect/atom-react";
import { groupsHere } from "@t3tools/client-runtime/zerops/movedAway";
import { hqOffer } from "@t3tools/shared/hqOffers";
import { useMemo } from "react";

import { hqNavigationAtom } from "../state/zerops";
import { useEnvironmentOffers } from "./useAddEnvironment";
import { useGitEnvironmentOffers } from "./useGitTargetOperations";

/** `groups` with only the projects this organization still has. */
export function useGroupsHere<
  Group extends { readonly projects: ReadonlyArray<{ projectId: string }> },
>(groups: ReadonlyArray<Group>): ReadonlyArray<Group> {
  const { structure } = useAtomValue(hqNavigationAtom);
  return useMemo(() => groupsHere(groups, structure), [groups, structure]);
}

/** Whether the reader may remove a place another organization has; not known while HQ has not said. */
export function useMovedPlaceRemovable(
  appId: string,
  place: { readonly id: string; readonly tier: "stage" | "production" },
): boolean | undefined {
  const stages = useEnvironmentOffers()(appId)?.stage;
  const production = hqOffer(useGitEnvironmentOffers(appId, place.id), "remove_production");
  if (place.tier === "stage") return stages;
  switch (production.kind) {
    case "allowed":
      return true;
    case "refused":
      return false;
    case "unknown":
      return undefined;
  }
}
