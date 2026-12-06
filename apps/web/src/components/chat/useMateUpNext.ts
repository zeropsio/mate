import { upNextOnMate } from "@t3tools/client-runtime/zerops/mateBar";
import { useMemo } from "react";

import { useAppTaskSource } from "~/zerops/useTaskSourceSettings";
import type { UpNextTask } from "./MessagesTimeline.logic";
import { useMateGroup } from "./runResultFacts";

const NONE: ReadonlyArray<UpNextTask> = [];

/** The tasks taken into a Mate that wait their turn, as its chat folds them; none for no Mate. */
export function useMateUpNext(mateProjectId: string | undefined): ReadonlyArray<UpNextTask> {
  const { groupId } = useMateGroup(mateProjectId);
  const read = useAppTaskSource("hqAppTasks", groupId ?? null).read.setting;
  const tasks = read.state === "known" ? read.held : undefined;
  return useMemo(
    () =>
      groupId === undefined || mateProjectId === undefined || tasks === undefined
        ? NONE
        : upNextOnMate(tasks, mateProjectId).map((task) => ({
            id: task.id,
            groupId,
            title: task.title,
            takenAt: task.takenAt ?? "",
          })),
    [groupId, mateProjectId, tasks],
  );
}
