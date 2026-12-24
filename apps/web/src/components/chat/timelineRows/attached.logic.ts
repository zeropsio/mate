import { type ConversationTurn, crewCardOf } from "../conversation.logic";
import { headedTask, opens } from "./openers.logic";
import type { MessagesTimelineRow } from "./row";
import { EARLIER_SEAM_ID } from "./seams.logic";

/**
 * Which turn each builder piece's card stands under, by the crew's cards that open the builder's
 * turns on it (their `taskId`): a piece the person's message opened (`own`) under the first turn
 * its card opened; a piece the builder was handed (`handed`) at its chapter's foot, under the last
 * turn from that card on, before the turn of a card about another piece. A piece whose card is not
 * in the conversation, or not loaded yet, stands nowhere. No clock places one: the crew's and the
 * turn's disagree.
 */
export function piecePlacement<Piece extends { readonly id: string }>(
  turns: ReadonlyArray<ConversationTurn>,
  own: ReadonlyArray<Piece>,
  handed: ReadonlyArray<Piece>,
): ReadonlyMap<string, ReadonlyArray<Piece>> {
  const first = new Map<string, string>();
  const last = new Map<string, string>();
  let chapter: string | null = null;
  for (const turn of turns) {
    const opener = turn.span.opener?.message;
    if (opener !== undefined && crewCardOf(opener) !== null)
      // A card about no piece (showing its work on a dev service) ends no chapter.
      chapter = opener.crewCard?.taskId ?? chapter;
    if (chapter === null) continue;
    if (!first.has(chapter)) first.set(chapter, turn.key);
    last.set(chapter, turn.key);
  }
  const placed = new Map<string, Piece[]>();
  const place = (piece: Piece, key: string | undefined) => {
    if (key !== undefined) placed.set(key, [...(placed.get(key) ?? []), piece]);
  };
  for (const piece of own) place(piece, first.get(piece.id));
  for (const piece of handed) place(piece, last.get(piece.id));
  return placed;
}

/** A row another part made in the conversation, and the keys its maker gave it. */
interface AttachedRow {
  readonly row: MessagesTimelineRow;
  /** The item it was made at; `null` where its maker named none (an older Mate's). */
  readonly itemId: string | null;
  /** The Board task whose chapter it closes; `null` for none. */
  readonly taskId: string | null;
  /**
   * A crew run's: it runs or waits on the person, never above the loaded turns' line, so its Stop
   * stays in reach; `false`, it ended and stands only at its own chapter or item. A put names neither.
   */
  readonly live?: boolean;
  /**
   * A crew run's: when its work last changed (a piece it worked went into the Mate's code), by the
   * Mate's clock; `null` before it did. A put names none.
   */
  readonly changedAt?: string | null;
}

/**
 * The row that draws the item by that id: its own row, or the card that holds it among its run's
 * record (a note the Mate wrote mid-run, a message sent into the run).
 */
export function holdsItem(row: MessagesTimelineRow, itemId: string): boolean {
  if (row.id === itemId || (row.kind === "message" && row.message.id === itemId)) return true;
  return (
    row.kind === "record" &&
    row.items.some((item) => "message" in item && item.message?.id === itemId)
  );
}

/**
 * The rows other parts made in the conversation, each where its keys say: at the foot of its task's
 * chapter (before the next task's heading, and the date over it), whatever else the chapter holds;
 * else after the item it was made at, or after the card holding the item's run when the page holds
 * the card but not that item yet, before the first thing that opened after that; one that names
 * neither at the conversation's end, in the order given, except a run that ended: with neither held
 * here it is not drawn. One whose item is in the turns not loaded yet stands there, not here, and
 * so does one that names neither while turns are not loaded, as it may have been made among them (a
 * board ask's put, whose ask is in them), unless it is live: a live one stands no higher than the
 * loaded turns' line (`seam:earlier`), right under it when its item is above. Never inside another
 * card: a card's rows (`cardRanges`) move down under it. No clock places one where it began: HQ's,
 * the crew's, the Mate's and the browser's disagree. Its work changed since (`changedAt`), it
 * follows that change down as a Draft's card follows the turn that changed it: after the newest
 * item the Mate drew before the change, within its chapter, before the first thing that opened
 * after that, so what is said later stacks under it. The Mate's own clock dates both that change
 * and its items.
 */
export function placeAttached(
  rows: MessagesTimelineRow[],
  cardRanges: Array<readonly [start: number, end: number]>,
  attached: ReadonlyArray<AttachedRow>,
  allLoaded: boolean,
  cardOfItem: (itemId: string) => string | null,
): void {
  for (const { row, itemId, taskId, live, changedAt } of attached) {
    const head =
      taskId === null ? -1 : rows.findLastIndex((other) => headedTask(other)?.taskId === taskId);
    const own =
      head >= 0 || itemId === null ? -1 : rows.findIndex((other) => holdsItem(other, itemId));
    // Its item in a stretch of a card the page holds but not that item yet: that card's last row.
    const card = own < 0 && itemId !== null ? cardOfItem(itemId) : null;
    const began =
      head >= 0 || own >= 0 || card === null
        ? own
        : rows.findLastIndex((other) => other.kind === "record" && other.turnId === card);
    const foot =
      head < 0 ? -1 : rows.findIndex((other, index) => index > head && headedTask(other) !== null);
    // The newest of its chapter's items the Mate drew before its work last changed: never above
    // where it began.
    const changed =
      changedAt == null
        ? -1
        : rows.findLastIndex(
            (other, index) =>
              index > head &&
              (foot < 0 || index < foot) &&
              (other.kind === "message" || other.kind === "record") &&
              Date.parse(other.createdAt) <= Date.parse(changedAt),
          );
    const item = Math.max(began, changed);
    const floor = live === true ? rows.findIndex((other) => other.id === EARLIER_SEAM_ID) + 1 : 0;
    const above = head < 0 && item < 0 && !allLoaded && (itemId !== null || live !== true);
    // Not live, it stands among the turns not loaded yet; live, under the load-earlier line, at the
    // top of the loaded turns where that line is drawn over the rows.
    if (above && !live) continue;
    // Ended, with neither its chapter nor its item held here (or named), it has no place here.
    if (live === false && head < 0 && item < 0) continue;
    const anchor = above ? floor - 1 : Math.max(head, item);
    const next =
      item >= 0
        ? rows.findIndex((other, index) => index > item && opens(other))
        : head >= 0
          ? foot
          : -1;
    let at = Math.max(above ? floor : next < 0 ? rows.length : next, floor);
    while (at > Math.max(anchor + 1, floor) && rows[at - 1]?.kind === "seam") at -= 1;
    for (const [start, end] of cardRanges) if (start < at && at < end) at = end;
    rows.splice(at, 0, row);
    cardRanges.forEach(([start, end], index) => {
      if (start >= at) cardRanges[index] = [start + 1, end + 1];
    });
  }
}
