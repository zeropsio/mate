import { useAtomValue } from "@effect/atom-react";
import {
  accountReadsAtom,
  hqAppMateWork,
  shownHqAppChangesAtom,
  shownHqNavigationAtom,
} from "@t3tools/client-runtime/data";
import {
  mateStandingRows,
  mateWorkRows,
  mateWorkStandingRows,
  type MateStandingLine,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";
import { flowMateChanges } from "@t3tools/client-runtime/zerops/projectFlow";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatShortTimestamp } from "~/timestampFormat";
import { useAccountDataOptional } from "./accountData";
import type { ZeropsMateIdentity } from "./mateIdentities";
import { useMatePreview } from "./projectFlows";
import { useZeropsSessionOptional } from "./sessionContext";
import { useHqAppDetails } from "./useHqAppDetail";
import { useHqPersonNames } from "./useZeropsMateOwners";

const NO_REPORTS: ReturnType<typeof hqAppMateWork.derive> = {};
const NO_ROWS: ReadonlyArray<MateStandingLine> = [];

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

/** The chat's two doors read one Mate's admitted rows from the mounted account. */
export function useZeropsMateStanding(
  mate: ZeropsMateIdentity | undefined,
  surface: "strip" | "pill" = "strip",
) {
  const session = useZeropsSessionOptional();
  const userId = session?.user?.id;
  const account = useAccountDataOptional();
  const data = account?.data;
  const orgId = account?.orgId ?? null;
  const groupId =
    session?.status === "signed-in" &&
    session.activeOrganization?.id === orgId &&
    mate?.chief !== true
      ? mate?.groupId
      : undefined;
  const projectId = mate?.projectId;
  const previews = useMatePreview(groupId, projectId);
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
  const report = useHqAppMateWork(groupId)[projectId ?? ""];
  const appIds = useMemo(() => (groupId === undefined ? [] : [groupId]), [groupId]);
  const detailRead = useHqAppDetails(appIds)[groupId ?? ""];
  const detail = detailRead?.changes;
  const person = useHqPersonNames(orgId ?? undefined);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const mateName = mate?.name;
  const { rows, inventory } = useMemo(() => {
    if (projectId === undefined || mateName === undefined)
      return { rows: NO_ROWS, inventory: undefined };
    const clock = (iso: string) => formatShortTimestamp(iso, timestampFormat);
    const reader: StandingReader = {
      mateName,
      userId,
      person,
      clock,
      relatedChange: (repo, number) =>
        detail?.find((change) => change.repo === repo && change.number === number) ??
        changes?.find((change) => change.repo === repo && change.number === number),
    };
    const mateChanges = flowMateChanges(changes, projectId, detail);
    const work = mateWorkRows(
      report?.work,
      detail?.filter((change) => change.mateProjectId === projectId) ?? mateChanges,
      report?.linked === true,
    );
    return {
      rows:
        surface === "pill"
          ? mateStandingRows(mateChanges, reader, "pill", undefined, previews)
          : mateWorkStandingRows(mateChanges, reader, work, previews),
      inventory:
        surface === "pill" && work.notDraftYet.length > 0
          ? {
              rows: work.notDraftYet,
              mateName,
              lastSeen: work.lastSeen === null ? null : clock(work.lastSeen),
            }
          : undefined,
    };
  }, [
    changes,
    detail,
    mateName,
    person,
    previews,
    projectId,
    report?.work,
    report?.linked,
    surface,
    timestampFormat,
    userId,
  ]);
  return {
    groupId,
    orgId,
    rows,
    inventory,
    changes,
    // The start strip needs a successful read. The standing rows can use held detail.
    detail: detailRead?.failure === null ? detail : undefined,
    hqLive,
    person,
  };
}
