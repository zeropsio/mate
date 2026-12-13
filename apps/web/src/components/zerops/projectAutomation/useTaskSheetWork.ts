/**
 * What a Board task's sheet draws its card from while no Draft holds its work: the Mate that has
 * it, else whichever takes it, as its path's tips name it; and its In progress card, the one its
 * Mate's conversation draws while its Mate is at it (`draftlessWorkCards`), with what its Mate's
 * copy holds so far: none once the Mate stops, before anyone has it, or where the reader's page
 * holds no conversation it was taken into.
 */
import type { ProcessMate, ProcessPerson } from "@t3tools/client-runtime/zerops/work/processSteps";
import { draftlessWorkCards } from "@t3tools/client-runtime/zerops/work/workCard";
import { useMemo } from "react";

import { formatDayAwareTimestamp } from "~/timestampFormat";
import type { BoardFace } from "~/zerops/useBoardTasks";
import { useNowMs } from "~/zerops/useNowMs";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";

import { useProjectName } from "~/zerops/projectDoor";

import { useChatDraftlessWork } from "../../chat/runResultFacts";
import { holderName } from "./BoardList";
import type { TaskSheetWork } from "./TaskSheet";
import type { BoardRow } from "./taskBoard.logic";

/** Who builds a task nobody has taken yet, as its path's tips name them. */
const WHOEVER_TAKES_IT = "a Mate";

export function useTaskSheetWork(
  row: BoardRow,
  face: BoardFace | undefined,
  /** The application whose Board holds it. */
  appId: string | undefined,
): TaskSheetWork {
  const projectId = row.holder?.projectId;
  const conversationId = row.conversationId;
  const lines = useChatDraftlessWork(projectId, conversationId);
  const session = useZeropsSessionOptional();
  const person = useHqPersonNames(session?.activeOrganization?.id);
  const now = useNowMs();
  const app = useProjectName(appId);
  const userId = session?.user?.id;
  return useMemo(() => {
    const you: ProcessPerson = {
      id: userId ?? "",
      name: (userId === undefined ? undefined : person(userId)) ?? "You",
    };
    const holder = row.holder;
    const owner: ProcessPerson =
      holder?.kind === "person" && holder.userId !== userId
        ? { id: holder.userId, name: holder.name }
        : you;
    const mate: ProcessMate = {
      id: projectId ?? "",
      name: holderName(row, face) ?? WHOEVER_TAKES_IT,
      tint: face?.tint ?? "slate",
      shape: face?.shape,
    };
    const work =
      projectId === undefined || conversationId === undefined
        ? null
        : draftlessWorkCards({
            mate,
            owner,
            lines,
            conversationId,
            title: row.title,
            running: row.atWork,
          });
    const making = work?.kind === "working" ? work.cards[0] : undefined;
    return {
      process: making?.card.process,
      ...(making === undefined
        ? {}
        : { held: { files: making.line.unsaved, commits: making.line.unpushed } }),
      mate,
      app: app ?? "",
      reader: { person: you, now, clock: (iso) => formatDayAwareTimestamp(iso, "locale") },
    };
  }, [app, conversationId, face, lines, now, person, projectId, row, userId]);
}
