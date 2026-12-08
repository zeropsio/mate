/**
 * One Mate's face where no menu row hands its facts over — the top bar of its chat: read from the
 * same records the row reads (its activity, its row's up, whose it is, its changes waiting on the
 * reader in Needs you, its life), so the two wear the same face at the same moment (`mateFace`).
 */
import { mateDeletionOfProject, mateGoing } from "@t3tools/client-runtime/data";
import { NO_MATE_ROW } from "~/zerops/mateRowFallback";
import { mateRow } from "@t3tools/client-runtime/data/projections/mate";
import type { EnvironmentId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";

import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { mateActivityAtom } from "./mateActivityAtoms";
import type { MateFaceFacts } from "./mateFace.logic";
import { mateIdentityPose, type ZeropsMateIdentity } from "./mateIdentities";
import { useInventoryRead } from "./inventoryContext";
import { useMateFaceWatch } from "./useMateMoments";
import { useAccountOrgId, useProjection } from "./accountData";
import { useNowMs } from "./useNowMs";
import { useMateWaitingChanges } from "./useNeedsYou";
import { useHqProjectPerson } from "./useZeropsMateOwners";

const NO_ACTIVITY = Atom.make<ZeropsAgentActivity | undefined>(undefined);

export function useMateFaceFacts(
  environmentId: EnvironmentId,
  mate: Pick<ZeropsMateIdentity, "projectId" | "connected" | "arrivingUntil"> | null,
): MateFaceFacts {
  const projectId = mate?.projectId;
  // The record its row reads (`mateActivityAtom`): what it does across its chats, HQ's word or
  // its socket's — never the chat on screen's alone.
  const activity = useAtomValue(
    projectId === undefined ? NO_ACTIVITY : mateActivityAtom(projectId),
  );
  const orgId = useAccountOrgId();
  const { up } = useProjection(
    mateRow,
    orgId === null || projectId === undefined ? null : { orgId, projectId },
    NO_MATE_ROW,
  );
  const mine = useHqProjectPerson(projectId ?? "")?.waitsOnViewer === true;
  const project = useInventoryRead()?.projects.find((entry) => entry.id === projectId);
  // Its changes that wait on the reader, as Needs you holds them for it.
  const reviewWaits = useMateWaitingChanges(projectId).size > 0;
  const deleting = project !== undefined && mateGoing(mateDeletionOfProject(project));
  const nowMs = useNowMs();
  const connected = mate?.connected ?? false;
  const { restarting, watched } = useMateFaceWatch({
    environmentId,
    projectId,
    arriving: mate?.arrivingUntil !== undefined,
    connected,
  });
  return {
    // Up as its row reads it (`mateRow.up`), or this tab holds its socket.
    connected: connected || up,
    activity,
    reviewWaits,
    mine,
    pose: {
      ...(mate === null ? {} : mateIdentityPose(mate, nowMs)),
      life: deleting ? "deleting" : "up",
    },
    restarting,
    watched,
  };
}
