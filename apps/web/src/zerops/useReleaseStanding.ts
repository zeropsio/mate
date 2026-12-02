/**
 * Where an application's merged tasks stand in its productions (`taskReleaseStanding`), read
 * beside its tasks while a surface that says their state is drawn: every surface that says a
 * merged task's word reads it from here, so the Board, a task's chapter and Usage say the same.
 */
import {
  changeReleaseStanding,
  taskReleaseStanding,
  type FlowPullRequest,
  type ReleaseStanding,
} from "@t3tools/client-runtime/zerops";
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

/** A merged change's position, once the application's positions read has covered it. */
export function useChangeReleaseStanding(appId: string | null) {
  const setting = useAppTaskSource("hqAppReleasePositions", appId).read.setting;
  return useCallback(
    ({ repository, number }: Pick<FlowPullRequest, "repository" | "number">) => {
      if (setting.state === "failed" || setting.state === "withheld") return "merged" as const;
      if (
        setting.state !== "known" ||
        !setting.held.asked.includes(`${repository}:${String(number)}`)
      )
        return undefined;
      return changeReleaseStanding(
        setting.held.positions.find(
          (position) => position.repo === repository && position.number === number,
        ),
      );
    },
    [setting],
  );
}

/**
 * Whether a merged task's work runs on the stage main feeds: every one of its changes is there, as
 * HQ's positions say (`ReleasePosition.stage`); false while HQ has not answered.
 */
export function useStageStanding(
  appId: string | null,
): (task: Pick<HqAppTask, "change" | "changes">) => boolean {
  const setting = useAppTaskSource("hqAppReleasePositions", appId).read.setting;
  return useCallback(
    (task) => {
      if (setting.state !== "known") return false;
      const changes = [...(task.change === null ? [] : [task.change]), ...(task.changes ?? [])];
      return (
        changes.length > 0 &&
        changes.every(
          ({ repo, number }) =>
            setting.held.positions.find(
              (position) => position.repo === repo && position.number === number,
            )?.stage === true,
        )
      );
    },
    [setting],
  );
}
