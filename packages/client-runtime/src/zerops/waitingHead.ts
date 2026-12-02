/**
 * What heads the things that wait on the reader where they are listed together — the strip over a
 * Mate's composer, the Board's box — and the ink a change's mark wears there. One answer for both:
 * the head counts only what asks the reader and offers the one press that walks their changes; a
 * change on its way is never counted as waiting.
 *
 * @module waitingHead
 */
import type { MateStandingLine } from "./mateNextStep.ts";

/** A thing listed: a Draft, a change, or something else that waits (a Mate's question, a release). */
export interface WaitingThing {
  readonly kind: "draft" | "change" | "other";
  readonly asks: boolean;
  readonly busy: boolean;
}

/**
 * The head's one press: Review for one change that asks, also beside a question or a release,
 * which open from their own rows; Review all for several.
 */
export type WaitingPress = "review" | "review-all";

export interface WaitingHead {
  /** "4 changes wait for you", "1 draft waits for you", "3 changes on their way". */
  readonly words: string;
  readonly count: number;
  /** Something waits on the reader. */
  readonly asks: boolean;
  readonly press: WaitingPress | undefined;
}

/** The ink of a change's mark: what blocks it, what asks the reader, what moves, what waits. */
export type WaitingTone = "blocks" | "asks" | "moves" | "waits";

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

function workCount(things: ReadonlyArray<WaitingThing>, adjective = ""): string | undefined {
  const drafts = things.filter((thing) => thing.kind === "draft").length;
  const changes = things.length - drafts;
  if (things.some((thing) => thing.kind === "other")) return undefined;
  const draftWords = `${String(drafts)} ${adjective}${plural(drafts, "draft", "drafts")}`;
  const changeWords = `${String(changes)} ${adjective}${plural(changes, "change", "changes")}`;
  if (drafts === 0) return changeWords;
  return changes === 0 ? draftWords : `${draftWords} and ${changeWords}`;
}

/**
 * The head over the things listed: how many ask the reader and the press that reviews their
 * changes; where none asks, how many are on their way, else how many are open (the Mate's own,
 * where a Mate is named).
 */
export function waitingHead(things: ReadonlyArray<WaitingThing>, mateName?: string): WaitingHead {
  const asking = things.filter((thing) => thing.asks);
  const count = asking.length;
  if (count > 0) {
    const reviewed = asking.filter((thing) => thing.kind !== "other").length;
    return {
      words: `${workCount(asking) ?? String(count)} ${plural(count, "waits", "wait")} for you`,
      count,
      asks: true,
      press: reviewed > 1 ? "review-all" : reviewed === 1 ? "review" : undefined,
    };
  }
  const all = things.length;
  const busy = things.every((thing) => thing.busy);
  const adjective = !busy && mateName === undefined ? "open " : "";
  const work =
    workCount(things, adjective) ?? `${String(all)} ${adjective}${plural(all, "thing", "things")}`;
  const words = busy
    ? `${work} on ${plural(all, "its", "their")} way`
    : mateName === undefined
      ? work
      : `${mateName}'s ${work}`;
  return { words, count: all, asks: false, press: undefined };
}

/** The ink of a change's mark by what its row says: trouble first, then the reader's, then motion. */
export function waitingTone(row: Pick<MateStandingLine, "tone" | "asks" | "busy">): WaitingTone {
  if (row.tone === "attention") return "blocks";
  if (row.asks) return "asks";
  if (row.busy) return "moves";
  return "waits";
}
