import { useAtomValue } from "@effect/atom-react";
import { accountReadsAtom, shownHqAppChangesAtom } from "@t3tools/client-runtime/data";
import { mateStandingRows, type MateStandingLine } from "@t3tools/client-runtime/zerops";
import { flowMateChanges } from "@t3tools/client-runtime/zerops/projectFlow";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatShortTimestamp } from "~/timestampFormat";
import { useAccountDataOptional } from "./accountData";
import type { ZeropsMateIdentity } from "./mateIdentities";
import { useZeropsSessionOptional } from "./sessionContext";
import { useHqAppDetails } from "./useHqAppDetail";
import { useHqPersonNames, useHqProjectPerson } from "./useZeropsMateOwners";

const NO_ROWS: ReadonlyArray<MateStandingLine> = [];

/** The chat's two doors read one Mate's admitted rows from the mounted account. */
export function useZeropsMateStanding(mate: ZeropsMateIdentity | undefined) {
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
  const appIds = useMemo(() => (groupId === undefined ? [] : [groupId]), [groupId]);
  const detail = useHqAppDetails(appIds)[groupId ?? ""]?.changes;
  const owner = useHqProjectPerson(projectId ?? "")?.owner;
  const person = useHqPersonNames(orgId ?? undefined);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const mateName = mate?.name;
  const ownerName = owner?.called;
  const rows = useMemo(() => {
    if (changes === undefined || projectId === undefined || mateName === undefined) return NO_ROWS;
    return mateStandingRows(flowMateChanges(changes, projectId, detail), {
      mateName,
      ownerName,
      userId,
      person,
      clock: (iso) => formatShortTimestamp(iso, timestampFormat),
      relatedChange: (repo, number) =>
        detail?.find((change) => change.repo === repo && change.number === number) ??
        changes.find((change) => change.repo === repo && change.number === number),
    });
  }, [changes, detail, mateName, ownerName, person, projectId, timestampFormat, userId]);
  return { groupId, orgId, rows };
}
