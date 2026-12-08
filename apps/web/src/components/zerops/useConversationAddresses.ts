import { mateCopiesRead } from "@t3tools/client-runtime/zerops/serviceMap";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useMemo } from "react";

import { useInventoryRead } from "~/zerops/inventoryContext";
import {
  useEnvironmentProjectRef,
  useZeropsMateCopies,
  useZeropsTopology,
} from "~/zerops/useZeropsFeeds";
import { useApplicationAddresses } from "./system/useApplicationAddresses";
import { useApplicationPlaces } from "./system/useApplicationPlaces";

/**
 * A conversation's application addresses, read from where the conversation stands: its Mate's
 * project, and the Draft the conversation holds (`VersionsFrom`), which its browser opens on.
 */
export function useConversationAddresses(
  environmentId: EnvironmentId | null,
  threadId: ThreadId | null,
) {
  const projectId = useEnvironmentProjectRef(environmentId)?.projectId;
  const project = useInventoryRead()?.projects.find(({ id }) => id === projectId);
  const groupId = project?.hq?.appId ?? undefined;
  const topology = useZeropsTopology(environmentId);
  const copies = useZeropsMateCopies(environmentId);
  const placement = project?.hq?.kind;
  const conversation = useMemo(
    () => ({
      projectId,
      topology: placement === "stage" || placement === "production" ? undefined : topology,
      copies: copies === undefined ? undefined : mateCopiesRead(copies),
    }),
    [copies, placement, projectId, topology],
  );
  const from = useMemo(
    () =>
      projectId === undefined || threadId === null
        ? undefined
        : { mateProjectId: projectId, conversationId: threadId },
    [projectId, threadId],
  );
  const application = useApplicationPlaces(groupId ?? "");
  return useApplicationAddresses(groupId, application, { conversation, from });
}
