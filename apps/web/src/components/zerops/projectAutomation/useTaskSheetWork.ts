/**
 * A taken task's Now while no Draft holds its work: the In progress card its Mate's conversation
 * draws for that work while its Mate is at it (`draftlessWorkCards`). None once the Mate stops, or where
 * the reader's page holds no conversation the task was taken into.
 */
import type { ProcessPerson } from "@t3tools/client-runtime/zerops/work/processSteps";
import { draftlessWorkCards } from "@t3tools/client-runtime/zerops/work/workCard";
import { useMemo } from "react";

import { formatDayAwareTimestamp } from "~/timestampFormat";
import type { BoardFace } from "~/zerops/useBoardTasks";
import { useNowMs } from "~/zerops/useNowMs";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";

import { useProjectName } from "~/zerops/projectDoor";

import { useChatDraftlessWork, useMateGroup } from "../../chat/runResultFacts";
import { holderName } from "./BoardList";
import type { TaskSheetWork } from "./TaskSheet";
import type { BoardRow } from "./taskBoard.logic";

export function useTaskSheetWork(
  row: BoardRow,
  face: BoardFace | undefined,
): TaskSheetWork | undefined {
  const projectId = row.holder?.projectId;
  const conversationId = row.conversationId;
  const lines = useChatDraftlessWork(projectId, conversationId);
  const session = useZeropsSessionOptional();
  const person = useHqPersonNames(session?.activeOrganization?.id);
  const now = useNowMs();
  const app = useProjectName(useMateGroup(projectId).groupId);
  const userId = session?.user?.id;
  return useMemo(() => {
    if (projectId === undefined || conversationId === undefined) return undefined;
    const you: ProcessPerson = {
      id: userId ?? "",
      name: (userId === undefined ? undefined : person(userId)) ?? "You",
    };
    const holder = row.holder;
    const owner: ProcessPerson =
      holder?.kind === "person" && holder.userId !== userId
        ? { id: holder.userId, name: holder.name }
        : you;
    const work = draftlessWorkCards({
      mate: {
        id: projectId,
        name: holderName(row, face) ?? "",
        tint: face?.tint ?? "slate",
        shape: face?.shape,
      },
      owner,
      lines,
      conversationId,
      place: "chapter",
      title: row.title,
      running: row.atWork,
    });
    const card = work?.kind === "working" ? work.cards[0]?.card : undefined;
    if (card === undefined) return undefined;
    return {
      process: card.process,
      app: app ?? "",
      reader: { person: you, now, clock: (iso) => formatDayAwareTimestamp(iso, "locale") },
    };
  }, [app, conversationId, face, lines, now, person, projectId, row, userId]);
}
