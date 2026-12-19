/** HQ's accepted setup identity: each birth's and each Mate's container import. */
import { hqStructuresScope, placementsScope } from "../families/hqNavigation.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

/** A known setup with no recorded handle stays null; it never borrows another process. */
export const creationImports: Projection<string, Readonly<Record<string, string | null>>> = {
  name: "creationImports",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const imports: Record<string, string | null> = {};
    for (const id of read.members(hqStructuresScope(orgId)).ids) {
      const structure = read.fact("hqStructure", id);
      if (structure.kind !== "known") continue;
      for (const birth of structure.value.births ?? []) {
        if (birth.projectId != null) imports[birth.projectId] = birth.importProcessId ?? null;
      }
    }
    for (const id of read.members(placementsScope(orgId)).ids) {
      const placement = read.fact("placement", id);
      if (placement.kind !== "known" || placement.value.mate == null) continue;
      imports[id] = placement.value.mate.importProcessId ?? imports[id] ?? null;
    }
    return imports;
  },
  equals: sameValue,
};
