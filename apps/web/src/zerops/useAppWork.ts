import { useAtomValue } from "@effect/atom-react";
import { appWork, changeWorkKey, EMPTY_APP_WORK } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import {
  useAccountDataOptional,
  useAccountOrgId,
  useDetailDemand,
  useProjection,
} from "./accountData";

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

/** A listed Mate updates when its selected Work's failure changes. */
export function useWorkFailure(appId: string | null, key: string | undefined) {
  const account = useAccountDataOptional();
  useDetailDemand("hqAppWork", undefined, key === undefined ? null : appId);
  const read =
    account?.orgId == null || appId === null || key === undefined
      ? EMPTY
      : account.data.project(appWork, { orgId: account.orgId, appId });
  return useAtomValue(read, (work) =>
    key === undefined ? undefined : work.rows.get(key)?.failed[0],
  );
}
