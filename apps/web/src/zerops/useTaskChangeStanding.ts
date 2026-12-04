import { useAtomValue } from "@effect/atom-react";
import { shownHqAppChangesAtom } from "@t3tools/client-runtime/data";
import type { HqNavigationMateTask } from "@t3tools/shared/hqStream";

import { linkedTaskStanding } from "./taskStatus";
import { useTaskRecord } from "./useTaskSourceSettings";

export function useOpenTaskChanges(appId: string | null) {
  return useAtomValue(shownHqAppChangesAtom, (apps) => (appId === null ? undefined : apps[appId]));
}

/** Navigation names the task. Its own record supplies the address of the open change. */
export function useMateTaskChangeStanding(
  appId: string | null,
  task: HqNavigationMateTask | null | undefined,
) {
  const taskId = task?.done === true ? task.id : null;
  const app = taskId === null ? null : appId;
  const changes = useOpenTaskChanges(app);
  const { record } = useTaskRecord(app, taskId);
  return linkedTaskStanding(record?.change, changes);
}
