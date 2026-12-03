import { useAtomValue } from "@effect/atom-react";
import {
  accountReadsAtom,
  hqAppMateWork,
  shownHqAppChangesAtom,
  shownHqNavigationAtom,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountDataOptional } from "./accountData";
import type { ZeropsMateIdentity } from "./mateIdentities";
import { useZeropsSessionOptional } from "./sessionContext";
import { useHqAppDetails } from "./useHqAppDetail";
import { useHqPersonNames } from "./useZeropsMateOwners";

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

/** Admitted changes and the successful detail answer that can clear a checkout start. */
export function useZeropsStartReading(mate: ZeropsMateIdentity | undefined) {
  const session = useZeropsSessionOptional();
  const account = useAccountDataOptional();
  const data = account?.data;
  const orgId = account?.orgId ?? null;
  const groupId =
    session?.status === "signed-in" &&
    session.activeOrganization?.id === orgId &&
    mate?.chief !== true
      ? mate?.groupId
      : undefined;
  const changesAtom = useMemo(
    () =>
      Atom.make((get) => {
        const mounted = get(accountReadsAtom);
        if (
          groupId === undefined ||
          mounted === null ||
          mounted.data !== data ||
          mounted.orgId !== orgId
        )
          return undefined;
        return get(shownHqAppChangesAtom)[groupId];
      }),
    [groupId, data, orgId],
  );
  const changes = useAtomValue(changesAtom);
  const hqLive = useAtomValue(shownHqNavigationAtom, (read) => read.link.kind === "live");
  const appIds = useMemo(() => (groupId === undefined ? [] : [groupId]), [groupId]);
  const detailRead = useHqAppDetails(appIds)[groupId ?? ""];
  const person = useHqPersonNames(orgId ?? undefined);
  return {
    groupId,
    changes,
    detail: detailRead?.failure === null ? detailRead.changes : undefined,
    hqLive,
    person,
  };
}
