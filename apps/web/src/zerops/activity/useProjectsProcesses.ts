/**
 * The processes of several projects at once — what runs, what ended this session and the newest
 * history — held while this is drawn and read from the account's store; a project the grant
 * withholds (DESIGN §4.2 G12) reads as not read. What a surface listing many Mates follows each
 * one's own process by, never a clock.
 */
import type { DetailDemand, ProjectProcesses } from "@t3tools/client-runtime/data";
import { useMemo } from "react";

import { projectAuthority, useInventoryRead } from "../inventoryContext";
import { useDetailHolds } from "../useDetailHolds";
import { useProjectsActivityRead } from "./useProjectActivity";

// Each project's history, held while it is followed.
const historyDemand = (ownerId: string): DetailDemand => ({
  family: "process",
  listing: "history",
  ownerId,
});

/** Each project's processes by id; none for a project not read yet, or one the grant withholds. */
export function useProjectsProcesses(
  projectIds: ReadonlyArray<string>,
): ReadonlyMap<string, ProjectProcesses | undefined> {
  const inventory = useInventoryRead();
  const admitted = useMemo(
    () =>
      inventory === null
        ? []
        : projectIds.filter((id) => projectAuthority(inventory, id).kind !== "withheld"),
    [inventory, projectIds],
  );
  useDetailHolds(admitted, historyDemand);
  const reads = useProjectsActivityRead(admitted);
  return useMemo(() => new Map(admitted.map((id) => [id, reads[id]] as const)), [admitted, reads]);
}
