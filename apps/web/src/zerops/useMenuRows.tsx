import { useAtomValue } from "@effect/atom-react";
import type { CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import { createSharer } from "@t3tools/shared/structuralSharing";
import { useMemo, useState } from "react";
import { menuRowsAtom, type MenuRows } from "./menuRows";
import { useZeropsSession } from "./ZeropsSessionProvider";

/**
 * The menu's rows for the organization in view (`menuRowsAtom`), and where HQ's word stands. Each
 * new list of candidates makes a new atom, which places every row anew: the rows are shared with
 * the ones this reader drew last (`createSharer`), so a row nothing changed stays the same row and
 * its memoised view does not draw again.
 */
export function useMenuRows<Row extends CandidateRow>(
  candidates: ReadonlyArray<Row>,
): MenuRows<Row> {
  const organizationId = useZeropsSession().activeOrganization?.id;
  const rows = useMemo(
    () => menuRowsAtom(organizationId, candidates),
    [organizationId, candidates],
  );
  const [share] = useState(() => createSharer<MenuRows<Row>>());
  return share(useAtomValue(rows));
}
