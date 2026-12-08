import { placeKind, type PlaceKind } from "@t3tools/client-runtime/data/projections/place";
import { mateCopiesRead } from "@t3tools/client-runtime/zerops/serviceMap";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useProjection } from "~/zerops/accountData";
import { useInventoryRead } from "~/zerops/inventoryContext";
import {
  useEnvironmentProjectRef,
  useZeropsMateCopies,
  useZeropsTopology,
} from "~/zerops/useZeropsFeeds";
import { useApplicationAddresses } from "./system/useApplicationAddresses";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";

const NO_PLACE_KIND = Atom.make<PlaceKind | null>(null);

/**
 * A conversation's application addresses, read from where the conversation stands: its Mate's
 * project, and the Draft the conversation holds (`VersionsFrom`), which its browser opens on.
 */
export function useConversationAddresses(thread: ScopedThreadRef | null) {
  const environmentId = thread?.environmentId ?? null;
  const ref = useEnvironmentProjectRef(environmentId);
  const projectId = ref?.projectId;
  const project = useInventoryRead()?.projects.find(({ id }) => id === projectId);
  const groupId = project?.hq?.appId ?? undefined;
  const topology = useZeropsTopology(environmentId);
  const copies = useZeropsMateCopies(environmentId);
  // A Stage's or Production's own services are its place's, never a conversation's.
  const place = useProjection(
    placeKind,
    useMemo(
      () =>
        ref === null ? null : { orgId: ref.organization.organizationId, projectId: ref.projectId },
      [ref],
    ),
    NO_PLACE_KIND,
  );
  const conversation = useMemo(
    () => ({
      projectId,
      topology: place === null ? topology : undefined,
      copies: copies === undefined ? undefined : mateCopiesRead(copies),
    }),
    [copies, place, projectId, topology],
  );
  const from = useMemo(
    () =>
      projectId === undefined || thread === null
        ? undefined
        : { mateProjectId: projectId, conversationId: thread.threadId },
    [projectId, thread],
  );
  const application = useApplicationPlaces(groupId ?? "");
  return useApplicationAddresses(groupId, application, { conversation, from });
}
