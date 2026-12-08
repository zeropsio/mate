/**
 * A taken task's Now while no Draft holds its work: the card its Mate's conversation draws for that
 * work (`draftlessWorkCards`), In progress while its Mate is at it and left over once it stops, with
 * the same presses. None where the reader's page holds no conversation the task was taken into.
 */
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { ProcessPerson } from "@t3tools/client-runtime/zerops/work/processSteps";
import { draftlessWorkCards } from "@t3tools/client-runtime/zerops/work/workCard";
import { useMemo } from "react";

import { formatDayAwareTimestamp } from "~/timestampFormat";
import { useAskMate } from "~/zerops/useAskMate";
import type { BoardFace } from "~/zerops/useBoardTasks";
import { useNowMs } from "~/zerops/useNowMs";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";

import { useChatDraftlessWork } from "../../chat/runResultFacts";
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
  const askMate = useAskMate();
  const now = useNowMs();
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
    const card = draftlessWorkCards({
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
    })[0]?.card;
    if (card === undefined) return undefined;
    return {
      process: card.process,
      reader: { person: you, now, clock: (iso) => formatDayAwareTimestamp(iso, "locale") },
      onPress: (press) => {
        if (press.act === "ask-to-open-draft")
          askMate(projectId, WORK_CARD_WORDS.openDraftAsk(row.title), {
            threadId: conversationId,
          });
        else if (press.act === "drop")
          askMate(projectId, WORK_CARD_WORDS.dropAsk(row.title), {
            send: false,
            threadId: conversationId,
          });
      },
    };
  }, [askMate, conversationId, face, lines, now, person, projectId, row, userId]);
}
