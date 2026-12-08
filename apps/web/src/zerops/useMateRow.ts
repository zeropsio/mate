import { mateRow, type MateRowFacts } from "@t3tools/client-runtime/data/projections/mate";

import { useAccountOrgId, useProjection } from "./accountData";
import { NO_MATE_ROW } from "./mateRowFallback";

/**
 * One Mate's row in the account's organization (`mateRow`): its name, face, whether it is up. The
 * no-Mate row (`NO_MATE_ROW`) while no project is named or the organization is unread.
 */
export function useMateRow(projectId: string | undefined): MateRowFacts {
  const orgId = useAccountOrgId();
  return useProjection(
    mateRow,
    orgId === null || projectId === undefined ? null : { orgId, projectId },
    NO_MATE_ROW,
  );
}
