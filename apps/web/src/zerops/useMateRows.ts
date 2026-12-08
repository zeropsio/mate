/**
 * The Mate door's rows as surfaces read them: every Mate's row in the organization shown
 * (`orgMateRows`), by project id.
 */
import { orgMateRows } from "@t3tools/client-runtime/data/projections/mate";

import { useAccountOrgId, useProjection } from "./accountData";
import { NO_MATE_ROWS } from "./mateRowFallback";

export function useMateRows(): ReturnType<typeof orgMateRows.derive> {
  return useProjection(orgMateRows, useAccountOrgId(), NO_MATE_ROWS);
}
