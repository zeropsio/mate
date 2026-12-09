import type { HqNavigationMateTask } from "@t3tools/shared/hqStream";

import { taskWorkStanding } from "@t3tools/client-runtime/zerops/work/taskStatus";
import { useTaskRecord } from "./useTaskSourceSettings";

/** Navigation names the task. Its own record carries HQ's Work verdict on it. */
export function useMateTaskChangeStanding(
  appId: string | null,
  task: HqNavigationMateTask | null | undefined,
) {
  const taskId = task?.done === true ? task.id : null;
  const { record } = useTaskRecord(taskId === null ? null : appId, taskId);
  return taskWorkStanding(record);
}
