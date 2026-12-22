/**
 * A person's choice about access as one press at HQ: the changes' ids come from the press's own
 * request id (`AccountOperations.press`), which stays while its answer is unknown, so the same
 * choice pressed again after a lost answer is the same access change.
 */
import type { HqAccessChange } from "@t3tools/client-runtime/zerops/hq";

import type { PressIntent } from "./accountOperations";

/** The operation id of a start's change number `index`: the press's own, then its neighbours. */
function changeId(requestId: string, index: number): string {
  if (index === 0) return requestId;
  const tail = Number.parseInt(requestId.slice(-4), 16) ^ index;
  return requestId.slice(0, -4) + tail.toString(16).padStart(4, "0");
}

export function accessChangePress(
  orgId: string,
  changes: ReadonlyArray<HqAccessChange>,
): PressIntent {
  return (requestId) => ({
    kind: "start-access-changes",
    orgId,
    changes: changes.map((change, index) => ({ id: changeId(requestId, index), change })),
  });
}
