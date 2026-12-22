import { draftsLeftByTurn, type ZeropsTimelineEntry } from "@t3tools/client-runtime/zerops/model";
import type { CrewRunEndReceipt } from "@t3tools/contracts";
import { useMemo, useRef } from "react";

import type { TimelineEntry } from "../../session-logic";
import { crewCardKeyAt, crewCardTexts } from "../ask/crewRunAsk.logic";

/** A run's end report, when it came (when the run ended), and what the turn it woke left. */
export interface CrewRunEnded {
  readonly receipt: CrewRunEndReceipt;
  readonly at: string;
  /**
   * The Drafts the Mate's turn the report woke left (`draftsLeftByTurn`): where a run on main put
   * its work (`crewTaskDraft`); empty where that turn left none or is not read.
   */
  readonly answered: ReadonlySet<number>;
}

const NONE_LEFT: ReadonlySet<number> = new Set();

const NONE: ReadonlyMap<string, CrewRunEnded> = new Map();

/** The key a run's report stands under beside its card's: its run's id, apart from any card key. */
export const crewRunEndKey = (run: string): string => `run:${run}`;

/**
 * The crew's end reports the conversation holds, by the crew-run card each names and by its run
 * (`crewRunEndKey`), with when it came and what the turn it woke left; the newest stands. Read off
 * the conversation's entries, never its drawn rows: a report right under its run's card draws no
 * row of its own, and that card reads how its run ended from here. A report that names its card by
 * its text alone (one pressed before cards had their place in their key, `crewCardKeyOf`) ends the
 * last card of that text said before it, never one said later.
 */
export function crewRunEndsOf(
  entries: ReadonlyArray<TimelineEntry>,
  /** The Drafts each of the conversation's turns left, by turn (`draftsLeftByTurn`). */
  leftByTurn: ReadonlyMap<string, ReadonlySet<number>>,
): ReadonlyMap<string, CrewRunEnded> {
  const ends = new Map<string, CrewRunEnded>();
  const standsIn = new Map<string, string>();
  for (const entry of entries) {
    if (entry.kind !== "message") continue;
    if (entry.message.role === "assistant")
      for (const text of crewCardTexts(entry.message.text)) standsIn.set(text, entry.message.id);
    const receipt = entry.message.crewCard?.runEnd;
    if (receipt === undefined) continue;
    const { turnId } = entry.message;
    const answered = turnId == null ? NONE_LEFT : (leftByTurn.get(turnId) ?? NONE_LEFT);
    const ended = { receipt, at: entry.createdAt, answered };
    if (receipt.ask !== undefined) {
      ends.set(receipt.ask, ended);
      const item = standsIn.get(receipt.ask);
      if (item !== undefined) ends.set(crewCardKeyAt(receipt.ask, item), ended);
    }
    if (receipt.run !== undefined) ends.set(crewRunEndKey(receipt.run), ended);
  }
  return ends;
}

/**
 * The conversation's crew end reports (`crewRunEndsOf`): the same map while no report arrives and
 * the turn one woke leaves nothing new, so the cards reading it redraw only when one does.
 */
export function useCrewRunEnds(
  entries: ReadonlyArray<TimelineEntry>,
  leftByTurn: ReadonlyMap<string, ReadonlySet<number>>,
): ReadonlyMap<string, CrewRunEnded> {
  const previous = useRef(NONE);
  return useMemo(() => {
    const next = crewRunEndsOf(entries, leftByTurn);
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
  }, [entries, leftByTurn]);
}

/**
 * The Drafts each of the conversation's turns left, by turn (`draftsLeftByTurn`): the same map
 * while they say the same, so the crew's end reports that read it are not read again.
 */
export function useDraftsLeftByTurn(
  entries: ReadonlyArray<ZeropsTimelineEntry>,
): ReadonlyMap<string, ReadonlySet<number>> {
  const key = useMemo(
    () => JSON.stringify([...draftsLeftByTurn(entries)].map(([turn, left]) => [turn, [...left]])),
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
