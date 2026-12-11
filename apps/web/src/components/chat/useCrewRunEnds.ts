import type { CrewRunEndReceipt } from "@t3tools/contracts";
import { useMemo, useRef } from "react";

import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
/** A run's end report, and when it came: when the run ended. */
interface CrewRunEnded {
  readonly receipt: CrewRunEndReceipt;
  readonly at: string;
}

const NONE: ReadonlyMap<string, CrewRunEnded> = new Map();

/** The key a run's report stands under beside its card's: its run's id, apart from any card key. */
export const crewRunEndKey = (run: string): string => `run:${run}`;

/**
 * The crew's end reports among the conversation's rows, by the crew-run card each names and by
 * its run (`crewRunEndKey`), with when it came; the newest stands. The same map while no report
 * arrives, so the cards reading it redraw only when one does.
 */
export function useCrewRunEnds(
  stableRows: ReadonlyArray<MessagesTimelineRow>,
): ReadonlyMap<string, CrewRunEnded> {
  const previous = useRef(NONE);
  return useMemo(() => {
    const next = new Map<string, CrewRunEnded>();
    for (const row of stableRows) {
      const receipt: CrewRunEndReceipt | undefined =
        row.kind === "crew-card" ? row.task.typed?.runEnd : undefined;
      if (receipt === undefined) continue;
      const ended = { receipt, at: row.createdAt };
      if (receipt.ask !== undefined) next.set(receipt.ask, ended);
      if (receipt.run !== undefined) next.set(crewRunEndKey(receipt.run), ended);
    }
    const kept = previous.current;
    if (
      next.size !== kept.size ||
      [...next].some(([key, ended]) => kept.get(key)?.receipt !== ended.receipt)
    ) {
      previous.current = next;
    }
    return previous.current;
  }, [stableRows]);
}
