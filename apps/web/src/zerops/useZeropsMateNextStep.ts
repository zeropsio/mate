import { useAtomValue } from "@effect/atom-react";
import { accountReadsAtom, hqAppMateWork } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

const NO_REPORTS: ReturnType<typeof hqAppMateWork.derive> = {};

/** Read the reports already delivered on the application's placements. */
export function useHqAppMateWork(groupId: string | undefined) {
  const reports = useMemo(
    () =>
      Atom.make((get) => {
        const account = get(accountReadsAtom);
        if (groupId === undefined || account?.orgId == null) return NO_REPORTS;
        return get(account.data.project(hqAppMateWork, { orgId: account.orgId, appId: groupId }));
      }),
    [groupId],
  );
  return useAtomValue(reports);
}
