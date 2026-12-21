import { mateRow, type MateRowFacts } from "@t3tools/client-runtime/data/projections/mate";
import { mateBoardPut, type MateBoardPut } from "@t3tools/client-runtime/data/projections/work";
import { Atom } from "effect/reactivity";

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

const READING_PUT = Atom.make<MateBoardPut>({ kind: "reading" });

/**
 * Whether the reader may put a task on Mate `projectId`'s Board, for it (`mateBoardPut`);
 * `reading` while no Mate is named or the organization is unread.
 */
export function useMateBoardPut(projectId: string | undefined): MateBoardPut {
  const orgId = useAccountOrgId();
  return useProjection(
    mateBoardPut,
    orgId === null || projectId === undefined ? null : { orgId, projectId },
    READING_PUT,
  );
}
