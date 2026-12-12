import { changesLeftByTurn, type ZeropsTimelineEntry } from "@t3tools/client-runtime/zerops/model";
import type { CrewRunEndReceipt } from "@t3tools/contracts";
import { useMemo, useRef } from "react";

import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
/** A run's end report, when it came (when the run ended), and what the turn it woke left. */
export interface CrewRunEnded {
  readonly receipt: CrewRunEndReceipt;
  readonly at: string;
  /**
   * The changes the Mate's turn the report woke left (`changesLeftByTurn`): where a run on main put
   * its work (`crewTaskDraft`); empty where that turn left none or is not read.
   */
  readonly answered: ReadonlySet<number>;
}

const NONE_LEFT: ReadonlySet<number> = new Set();

const NONE: ReadonlyMap<string, CrewRunEnded> = new Map();

/** The key a run's report stands under beside its card's: its run's id, apart from any card key. */
export const crewRunEndKey = (run: string): string => `run:${run}`;

/**
 * The crew's end reports among the conversation's rows, by the crew-run card each names and by
 * its run (`crewRunEndKey`), with when it came and what the turn it woke left; the newest stands.
 * The same map while no report arrives and that turn leaves nothing new, so the cards reading it
 * redraw only when one does.
 */
export function useCrewRunEnds(
  stableRows: ReadonlyArray<MessagesTimelineRow>,
  /** The changes each of the conversation's turns left, by turn (`changesLeftByTurn`). */
  leftByTurn: ReadonlyMap<string, ReadonlySet<number>>,
): ReadonlyMap<string, CrewRunEnded> {
  const previous = useRef(NONE);
  return useMemo(() => {
    const next = new Map<string, CrewRunEnded>();
    for (const row of stableRows) {
      const receipt: CrewRunEndReceipt | undefined =
        row.kind === "crew-card" ? row.task.typed?.runEnd : undefined;
      if (receipt === undefined) continue;
      const answered =
        row.kind === "crew-card" && row.turnId !== undefined
          ? (leftByTurn.get(row.turnId) ?? NONE_LEFT)
          : NONE_LEFT;
      const ended = { receipt, at: row.createdAt, answered };
      if (receipt.ask !== undefined) next.set(receipt.ask, ended);
      if (receipt.run !== undefined) next.set(crewRunEndKey(receipt.run), ended);
    }
    const kept = previous.current;
    if (
      next.size !== kept.size ||
      [...next].some(([key, ended]) => {
        const was = kept.get(key);
        return (
          was?.receipt !== ended.receipt ||
          was.answered.size !== ended.answered.size ||
          [...ended.answered].some((number) => !was.answered.has(number))
        );
      })
    ) {
      previous.current = next;
    }
    return previous.current;
  }, [stableRows, leftByTurn]);
}

/**
 * The changes each of the conversation's turns left, by turn (`changesLeftByTurn`): the same map
 * while they say the same, so the crew's end reports that read it are not read again.
 */
export function useChangesLeftByTurn(
  entries: ReadonlyArray<ZeropsTimelineEntry>,
): ReadonlyMap<string, ReadonlySet<number>> {
  const key = useMemo(
    () => JSON.stringify([...changesLeftByTurn(entries)].map(([turn, left]) => [turn, [...left]])),
    [entries],
  );
  return useMemo(
    () =>
      new Map(
        (JSON.parse(key) as Array<[string, Array<number>]>).map(([turn, left]) => [
          turn,
          new Set(left),
        ]),
      ),
    [key],
  );
}
