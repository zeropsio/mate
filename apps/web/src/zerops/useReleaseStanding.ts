/**
 * Where an application's merged tasks stand in its productions (`taskReleaseStanding`), read
 * beside its tasks while a surface that says their state is drawn: every surface that says a
 * merged task's word reads it from here, so the Board, a task's chapter and Usage say the same.
 */
import { taskReleaseStanding, type ReleaseStanding } from "@t3tools/client-runtime/zerops";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { useCallback } from "react";
import { useAppTaskSource } from "./useTaskSourceSettings";

export type ReleaseStandingOf = (
  task: Pick<HqAppTask, "change" | "changes">,
) => ReleaseStanding | undefined;

/**
 * A merged task's standing by its record: `undefined` while HQ has not answered for its changes
 * (before the first answer, or just after it merged); merged where the read failed or was refused.
 */
export function useReleaseStanding(appId: string | null): ReleaseStandingOf {
  const setting = useAppTaskSource("hqAppReleasePositions", appId).read.setting;
  return useCallback(
    (task) => {
      const changes = [...(task.change === null ? [] : [task.change]), ...(task.changes ?? [])];
      switch (setting.state) {
        case "known":
          return taskReleaseStanding(changes, setting.held);
        case "failed":
        case "withheld":
          return taskReleaseStanding(changes, null);
        default:
          return undefined;
      }
    },
    [setting],
  );
}
