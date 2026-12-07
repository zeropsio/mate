/** Conversation permission is read from admission; signers never establish client permission. */
import { readsAlong } from "@t3tools/client-runtime/data";
import {
  mateConversationOffers,
  mateDoors,
  OWN_MATE_REACH,
} from "@t3tools/client-runtime/zerops/mateAccess";
import type { EnvironmentId } from "@t3tools/contracts";
import type { HqMateEntry } from "@t3tools/shared/hqStream";
import { useEnvironmentMateEntry } from "../state/session";
import { usePlatformCapabilities } from "./usePlatformCapabilities";
import { useHqProjectPerson, zeropsMateOwnerOf } from "./useZeropsMateOwners";
import { useEnvironmentProjectRef } from "./useZeropsFeeds";
import { useZeropsSessionOptional } from "./ZeropsSessionProvider";

export function useMateConversationOffers(
  environmentId: EnvironmentId | null,
  listedEntry: HqMateEntry | undefined,
) {
  return mateConversationOffers(useEnvironmentMateEntry(environmentId) ?? listedEntry);
}

function useMateReadAccess(environmentId: EnvironmentId | null) {
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const project = useEnvironmentProjectRef(environmentId);
  const people = useHqProjectPerson(project?.projectId ?? "");
  const owner = zeropsMateOwnerOf(people?.owner, viewerSubject);
  const capabilities = usePlatformCapabilities(environmentId);
  const offers = useMateConversationOffers(environmentId, people?.entry);
  const watching = offers.read && !offers.write;
  return {
    watching,
    readOnly:
      watching ||
      readsAlong({
        operate: project === null ? undefined : capabilities.operate,
        owner:
          people?.owned === false
            ? null
            : owner === undefined
              ? undefined
              : { mine: owner.isViewer },
      }),
  };
}

/** Whether the viewer watches this Mate: HQ lets them read its conversations and not write. */
export function useMateWatching(environmentId: EnvironmentId | null): boolean {
  return useMateReadAccess(environmentId).watching;
}

export function useMateReadOnly(environmentId: EnvironmentId | null): boolean {
  return useMateReadAccess(environmentId).readOnly;
}

/**
 * What the viewer reaches in this Mate, by door (`mateDoors`): HQ's entry, from the live
 * connection or else the person facts, and their project role from the person facts. A connection
 * HQ admits nobody to is the person's own.
 */
export function useMateReach(environmentId: EnvironmentId | null) {
  const project = useEnvironmentProjectRef(environmentId);
  const person = useHqProjectPerson(project?.projectId ?? "");
  const entry = useEnvironmentMateEntry(environmentId) ?? person?.entry;
  return entry === undefined ? OWN_MATE_REACH : mateDoors(entry, person?.role);
}
