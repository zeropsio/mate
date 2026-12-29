import { upNextOnMate } from "@t3tools/client-runtime/zerops/mateBar";
import { useMemo } from "react";

import { useCrewOnTask } from "~/zerops/crew/useBoardCrewGive";
import { useAppTaskSource } from "~/zerops/useTaskSourceSettings";
import type { UpNextTask } from "./timelineRows/row";
import { useMateGroup } from "../../zerops/useMateGroup";

const NONE: ReadonlyArray<UpNextTask> = [];
const NO_MATE: ReadonlyArray<string> = [];

/**
 * The tasks taken into a Mate that wait their turn, as its chat folds them, each with the Mate's
 * crew that holds it, as its Board row names it (`useCrewOnTask`); none for no Mate.
 */
export function useMateUpNext(mateProjectId: string | undefined): ReadonlyArray<UpNextTask> {
  const { groupId } = useMateGroup(mateProjectId);
  const read = useAppTaskSource("hqAppTasks", groupId ?? null).read.setting;
  const tasks = read.state === "known" ? read.held : undefined;
  const crewOnOf = useCrewOnTask(mateProjectId === undefined ? NO_MATE : [mateProjectId]);
  return useMemo(() => {
    if (groupId === undefined || mateProjectId === undefined || tasks === undefined) return NONE;
    const holder = { projectId: mateProjectId };
    return upNextOnMate(tasks, mateProjectId).map((task) => ({
      id: task.id,
      groupId,
      title: task.title,
      takenAt: task.takenAt ?? "",
      crewOn: crewOnOf({ id: task.id, holder }),
      ...(task.stands === undefined ? {} : { stands: task.stands }),
    }));
  }, [crewOnOf, groupId, mateProjectId, tasks]);
}
