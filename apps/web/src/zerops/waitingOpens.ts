import type { ScopedThreadRef } from "@t3tools/contracts";

import { openCrewView } from "./crew/crewTab";
import type { WaitingCrew } from "./waiting.logic";

/** A crew's wait pressed: its Mate's Crew tab, on the crewmate that waits. */
export function openCrewWait(
  thread: ScopedThreadRef,
  {
    crewmate,
    need,
  }: Pick<WaitingCrew, "need"> & { readonly crewmate: Pick<WaitingCrew["crewmate"], "handle"> },
): void {
  openCrewView(thread, {
    kind: "crewmate",
    handle: crewmate.handle,
    ...(need.kind === "row" && need.row === "delivery-failed" ? { deliveryId: need.rowId } : {}),
    ...(need.crewId !== undefined ? { crew: need.crewId } : {}),
  });
}
