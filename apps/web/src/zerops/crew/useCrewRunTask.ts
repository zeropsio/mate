/**
 * The Board task the crew's run that is on is for (`CrewRun.from.task`, set by Start on a card in
 * that task's chapter): its id, its application, whose Board opens at it, and its title off that
 * Board's read, `null` while unread. `null` for a run for no task, or with no run on.
 */
import { crewRunActive } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import type { CrewRun, EnvironmentId, MateTaskSource } from "@t3tools/contracts";

import { useTaskRecord } from "../useTaskSourceSettings";
import { useMateAppId } from "../useTaskSession";

export interface CrewRunTask {
  readonly appId: string;
  readonly taskId: string;
  readonly title: string | null;
  /** Where it came from, off the same read: its ways (Mark done, Put back) are read by it. */
  readonly source: MateTaskSource | null;
}

export function useCrewRunTask(
  environmentId: EnvironmentId,
  run: CrewRun | null,
): CrewRunTask | null {
  const on = crewRunActive(run);
  return useCrewTask(environmentId, on ? (run.from?.task ?? null) : null);
}

/** The Board task `taskId` a crew's run is for, read as `useCrewRunTask` reads it; `null` for none. */
export function useCrewTask(
  environmentId: EnvironmentId,
  taskId: string | null,
): CrewRunTask | null {
  const appId = useMateAppId(environmentId);
  // The Board is read only for a run that names a task.
  const { record } = useTaskRecord(taskId === null ? null : appId, taskId);
  if (taskId === null || appId === null) return null;
  return { appId, taskId, title: record?.title ?? null, source: record?.source ?? null };
}
