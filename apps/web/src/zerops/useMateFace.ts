/**
 * One Mate's face where no menu row hands its facts over — the top bar of its chat: read from the
 * same records the row reads (its activity, its row's up, whose it is, its change's review, its
 * life), so the two wear the same face at the same moment (`mateFace`).
 */
import {
  mateDeletionOfProject,
  mateGoing,
  changeWorkKey,
  shownHqAppChangesAtom,
  shownHqNavigationAtom,
} from "@t3tools/client-runtime/data";
import { mateRow } from "@t3tools/client-runtime/data/projections/mate";
import { readZeropsMembership } from "@t3tools/client-runtime/zerops";
import type { EnvironmentId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { mateActivityAtom } from "./mateActivityAtoms";
import type { MateFaceFacts } from "./mateFace.logic";
import { mateIdentityPose, type ZeropsMateIdentity } from "./mateIdentities";
import { useInventoryRead } from "./inventoryContext";
import { useMateFaceWatch } from "./useMateMoments";
import { useAccountOrgId, useProjection } from "./accountData";
import { useNowMs } from "./useNowMs";
import { useHqProjectPerson } from "./useZeropsMateOwners";

const NO_ACTIVITY = Atom.make<ZeropsAgentActivity | undefined>(undefined);
const NO_MATE_ROW = Atom.make<ReturnType<typeof mateRow.derive>>({
  mate: false,
  name: "Mate",
  up: false,
  version: undefined,
  updateFailed: false,
  automated: false,
  moment: undefined,
});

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
  const groupId = readZeropsMembership(project).groupId;
  const reviewWaitsAtom = useMemo(
    () =>
      Atom.make((get) => {
        if (groupId === undefined || projectId === undefined) return false;
        const asks = get(shownHqNavigationAtom).structure?.apps.find(
          (app) => app.id === groupId,
        )?.asks;
        return (
          asks !== undefined &&
          (get(shownHqAppChangesAtom)[groupId] ?? []).some(
            (change) =>
              change.mateProjectId === projectId &&
              Object.hasOwn(asks, changeWorkKey(change.repo, change.number)),
          )
        );
      }),
    [groupId, projectId],
  );
  const reviewWaits = useAtomValue(reviewWaitsAtom);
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
