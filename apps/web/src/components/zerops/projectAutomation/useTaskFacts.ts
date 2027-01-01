import { projectMates } from "@t3tools/client-runtime/data/projections/mate";
import { zeropsAccountDisplay } from "@t3tools/client-runtime/zerops";
import { roleAtLeast } from "@t3tools/shared/zeropsRoles";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { hqPlacementsAtom } from "~/state/zerops";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useMateFaces, useMatesWorking, type BoardFace } from "~/zerops/useBoardTasks";
import { useAppNeedsYou } from "~/zerops/useNeedsYou";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";

import type { BoardContext } from "./taskBoard.logic";

const NO_MATES = Atom.make<ReturnType<typeof projectMates.derive>>(undefined);

/**
 * What a task's standing is read from beside HQ's record of it, the same for every place that
 * draws one (`boardOf`): the names, what navigation says now, and what is asked of the reader.
 */
export function useTaskFacts(
  appId: string | null,
  tasks: Parameters<typeof useMatesWorking>[0],
): { readonly facts: BoardContext; readonly faces: ReadonlyMap<string, BoardFace> } {
  const orgId = useAccountOrgId();
  const members = useProjection(
    projectMates,
    orgId === null || appId === null ? null : { orgId, groupId: appId },
    NO_MATES,
  );
  const inLine = members?.some((mate) => mate.automated && mate.projectId !== null) === true;
  const placements = useAtomValue(hqPlacementsAtom);
  const session = useZeropsSessionOptional();
  const viewerId = session?.user?.id;
  const viewerName = zeropsAccountDisplay(session?.user ?? null).fullName ?? undefined;
  const repairs = roleAtLeast(session?.activeOrganization?.roleCode, "ADMIN");
  const personName = useHqPersonNames(session?.activeOrganization?.id);
  const faces = useMateFaces();
  const working = useMatesWorking(tasks, faces);
  const { answers, asks, tasks: waitingTasks } = useAppNeedsYou(appId);
  const facts = useMemo((): BoardContext => {
    const live = new Map(
      placements === null
        ? undefined
        : [...placements.values()].flatMap(({ mate }) =>
            mate?.task == null ? [] : [[mate.task.id, mate.task] as const],
          ),
    );
    return {
      ...(appId === null ? {} : { appId }),
      inLine,
      live,
      answers,
      waitingTasks,
      asks,
      viewerId,
      viewerName,
      repairs,
      personName,
      mateName: (projectId) => faces.get(projectId)?.name,
      working,
    };
  }, [
    appId,
    inLine,
    placements,
    answers,
    waitingTasks,
    asks,
    viewerId,
    viewerName,
    repairs,
    personName,
    faces,
    working,
  ]);
  return { facts, faces };
}
