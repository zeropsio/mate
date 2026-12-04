import {
  appWork,
  changeWorkKey,
  EMPTY_APP_WORK,
  type AppWorkRow,
} from "@t3tools/client-runtime/data";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { useCallback } from "react";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useDetailDemand, useProjection } from "./accountData";

const EMPTY = Atom.make(EMPTY_APP_WORK);

export function useAppWork(appId: string | null) {
  const orgId = useAccountOrgId();
  useDetailDemand("hqAppWork", undefined, appId);
  return useProjection(appWork, orgId === null || appId === null ? null : { orgId, appId }, EMPTY);
}

export function useWorkChange(
  appId: string | null,
  change: { readonly repo: string; readonly number: number },
) {
  return useAppWork(appId).rows.get(changeWorkKey(change.repo, change.number));
}

type TaskChanges = Pick<HqAppTask, "change" | "changes">;
export type ReleaseStanding = "live" | "waiting" | "final" | "merged";
export type ReleaseStandingOf = (task: TaskChanges) => ReleaseStanding | undefined;

function taskChanges({ change, changes }: TaskChanges) {
  return [...(change === null ? [] : [change]), ...(changes ?? [])];
}

export function releaseWord(
  row: Pick<AppWorkRow, "state" | "stands"> | undefined,
): ReleaseStanding | undefined {
  if (row === undefined || row.state === "unknown") return undefined;
  if (row.state === "live") return "live";
  if (row.stands?.reason === "outside-production" || row.stands?.reason === "not-production")
    return "final";
  if (row.stands?.release === "carried" || row.stands?.release === "pending") return "waiting";
  return "merged";
}

/** The Production standing shown for a task's changes comes from HQ Work. */
export function useReleaseStanding(appId: string | null): ReleaseStandingOf {
  const { rows } = useAppWork(appId);
  return useCallback(
    (task) => {
      const words = taskChanges(task).map(({ repo, number }) =>
        releaseWord(rows.get(changeWorkKey(repo, number))),
      );
      if (words.length === 0 || words.some((word) => word === undefined)) return undefined;
      if (words.every((word) => word === "live")) return "live";
      if (words.includes("waiting")) return "waiting";
      if (words.every((word) => word === "live" || word === "final")) return "final";
      return "merged";
    },
    [rows],
  );
}

export function useStageStanding(appId: string | null): (task: TaskChanges) => boolean {
  const { rows } = useAppWork(appId);
  return useCallback(
    (task) => {
      const changes = taskChanges(task);
      return (
        changes.length > 0 &&
        changes.every(
          ({ repo, number }) => rows.get(changeWorkKey(repo, number))?.stands?.stage === true,
        )
      );
    },
    [rows],
  );
}
