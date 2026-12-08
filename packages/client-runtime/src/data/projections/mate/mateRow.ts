import type { Projection } from "../../store.ts";
import { placementsScope } from "../../families/hqNavigation.ts";
import { sameValue } from "../equal.ts";
import { hqMateOverview, hqMatePresence } from "../hqMates.ts";
import type { MateProjectKey } from "../mateAttention.ts";

/** What HQ's navigation says of one placed Mate for the reader's lists. */
export interface MateRowFacts {
  /** `mate.serverVersion` on a row: the server version HQ last heard from it. */
  readonly version: string | undefined;
  /** `mate.state` is `update_failed`: the last automatic update named a version it failed to start. */
  readonly updateFailed: boolean;
  /** HQ holds one of its links open (`mate.connection`'s HQ half, `mateAwake`). */
  readonly hqLinked: boolean;
}

/** A Mate HQ places nowhere for the reader, or not yet read. */
const NO_ROW: MateRowFacts = { version: undefined, updateFailed: false, hqLinked: false };

export const mateRow: Projection<MateProjectKey, MateRowFacts> = {
  name: "mateRow",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    if (!read.members(placementsScope(key.orgId)).ids.includes(key.projectId)) return NO_ROW;
    const placement = read.fact("placement", key.projectId);
    if (placement.kind !== "known") return NO_ROW;
    return {
      version: hqMateOverview.derive(read, key)?.identity?.serverVersion,
      updateFailed: placement.value.mate?.state === "update_failed",
      hqLinked: hqMatePresence.derive(read, key)?.online === true,
    };
  },
  equals: sameValue,
};
