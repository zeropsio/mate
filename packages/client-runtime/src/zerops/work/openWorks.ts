/**
 * The row of open works above a conversation's composer (design state 13, "in flight"): one quiet
 * token per work its cards hold that is short of Live, each with its stop, its word and its title,
 * in the conversation's order. It stands only where the conversation holds two or more such works:
 * with one, its card is enough, and the rule never follows where the person scrolled.
 */
import type { ProcessReader, WorkProcess } from "./processSteps.ts";
import { cardStanding, type WorkStanding } from "./workCard.ts";

/** A work the conversation's cards hold: its change, its title and the moment it stands at. */
export interface ConversationWork {
  readonly repo: string;
  readonly number: number;
  readonly title: string;
  /** `null` while HQ's record is unread, or where the work ended without going live (dropped). */
  readonly process: WorkProcess | null;
}

/** One token of the row: the work and where it stands for the reader (`cardStanding`). */
export interface OpenWork {
  readonly repo: string;
  readonly number: number;
  readonly title: string;
  readonly standing: WorkStanding;
}

/** The fewest open works that draw the row. */
const ROW_FROM = 2;

export function openWorks(
  works: ReadonlyArray<ConversationWork>,
  reader: ProcessReader,
): ReadonlyArray<OpenWork> {
  const open = works.flatMap(({ process, ...work }) =>
    process === null || process.at === "live"
      ? []
      : [{ ...work, standing: cardStanding(process, reader) }],
  );
  return open.length < ROW_FROM ? [] : open;
}
