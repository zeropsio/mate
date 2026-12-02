import type { CrewRunEndReceipt } from "@t3tools/contracts";
import { useMemo, useRef } from "react";

import type { MessagesTimelineRow } from "./MessagesTimeline.logic";

const NONE: ReadonlyMap<string, CrewRunEndReceipt> = new Map();

/**
 * The crew's end reports among the conversation's rows, by the crew-run card each names; the
 * newest naming a card stands. The same map while no report arrives, so the cards reading it
 * redraw only when one does.
 */
export function useCrewRunEnds(
  stableRows: ReadonlyArray<MessagesTimelineRow>,
): ReadonlyMap<string, CrewRunEndReceipt> {
  const previous = useRef(NONE);
  return useMemo(() => {
    const next = new Map<string, CrewRunEndReceipt>();
    for (const row of stableRows) {
      const receipt = row.kind === "crew-card" ? row.task.typed?.runEnd : undefined;
      if (receipt?.ask !== undefined) next.set(receipt.ask, receipt);
    }
    const kept = previous.current;
    if (next.size !== kept.size || [...next].some(([ask, receipt]) => kept.get(ask) !== receipt)) {
      previous.current = next;
    }
    return previous.current;
  }, [stableRows]);
}
