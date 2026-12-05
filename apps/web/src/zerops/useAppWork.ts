import {
  appWork,
  changeWorkKey,
  EMPTY_APP_WORK,
  taskReleaseStanding,
  taskStageStanding,
  type ReleaseStandingOf,
} from "@t3tools/client-runtime/data";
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

export function useReleaseStanding(appId: string | null): ReleaseStandingOf {
  const { rows } = useAppWork(appId);
  return useCallback((task) => taskReleaseStanding(rows, task), [rows]);
}

export function useStageStanding(appId: string | null) {
  const { rows } = useAppWork(appId);
  return useCallback(
    (task: Parameters<typeof taskStageStanding>[1]) => taskStageStanding(rows, task),
    [rows],
  );
}
