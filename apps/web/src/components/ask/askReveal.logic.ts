/**
 * The decision behind taking a person to an ask's card (`askReveal.ts`): what a reveal does next
 * while the card's row may stand in turns the conversation has not read yet.
 */

/** What a reveal does next. */
export type RevealStep =
  /** The row is there: scroll to it, ring its card and focus its first control. */
  | { readonly kind: "show"; readonly index: number }
  /** No turn of the conversation holds the card, and it has a place of its own (its work's sheet): go there. */
  | { readonly kind: "elsewhere" }
  /** A Draft no run of this conversation left, whose card HQ says another conversation holds: go there. */
  | { readonly kind: "conversation" }
  /** Ask the conversation for its next earlier turns. */
  | { readonly kind: "read-earlier" }
  /** Earlier turns are on their way, or the pressed Draft's Work verdict or holder is being read. */
  | { readonly kind: "wait" }
  /** All of the conversation is read and no row holds the card: it is gone. */
  | { readonly kind: "gone" }
  /** The earlier turns asked for did not come. */
  | { readonly kind: "unread" };

/** What the conversation's own record and HQ say of a pressed Draft (`pressDraft`). */
interface DraftPlace {
  /** A run the conversation holds left it: handed it over or pushed it (`useDrawnWork`). */
  readonly left: boolean;
  /** Its Work verdict is not read yet: whether its card is drawn is not known (`workUnreadOf`). */
  readonly unread: boolean;
  /**
   * Which conversation HQ's Work row of it says holds its card (`useDraftHolder`): not read yet,
   * none (or several, or one of another Mate's), this one, or another of its Mate's.
   */
  readonly holder: "reading" | "none" | "here" | "elsewhere";
}

/**
 * The next step of a reveal: the row once it holds the card. A Draft's card is where a run the
 * conversation holds left it, so it never reads earlier turns: one its runs left waits only while
 * its own verdict is unread, then goes to its sheet where no row draws it; one they never left goes
 * to another conversation HQ says holds its card, once HQ's Work is read, else (HQ names none, or
 * this one) to its sheet at once. Any other card is read
 * back to through the conversation's earlier turns, a page at a time, each asked for once — a page
 * that came back with the turns beginning where they did before was not read; with no earlier
 * turns left the card is in none of them: a card with a place of its own goes there, any other is
 * gone. A card the conversation is known to hold is gone to however much of the conversation is
 * read; one with a place of its own that nothing places in the conversation goes to that place
 * without the read.
 */
export function revealStep(input: {
  /** The row that holds the card; -1 where none of the rows read does. */
  readonly index: number;
  /** Earlier turns the conversation has not read: where the read ones begin, and whether a read is
   * on its way; `null` once every turn is read. */
  readonly earlier: { readonly from: string; readonly loading: boolean } | null;
  /** The read this reveal asked for: where the read turns began then, and whether it was seen on
   * its way since; `null` before it asked. */
  readonly asked: { readonly from: string; readonly seenLoading: boolean } | null;
  /** The card has a place of its own to go to where no turn holds it. */
  readonly elsewhere: boolean;
  /** The conversation is known to hold the card: it is read back to before that place is tried. */
  readonly known: boolean;
  /** The card is a Draft's: where it is, as the conversation's record and HQ say it. */
  readonly draft?: DraftPlace | undefined;
}): RevealStep {
  if (input.index >= 0) return { kind: "show", index: input.index };
  const nowhere: RevealStep = input.elsewhere ? { kind: "elsewhere" } : { kind: "gone" };
  const { draft } = input;
  if (draft !== undefined) {
    // A half-read answer never sends the press elsewhere: its card may be drawn once it is read.
    if (draft.left) return draft.unread ? { kind: "wait" } : nowhere;
    if (draft.holder === "reading") return { kind: "wait" };
    // HQ naming this very conversation, with no run of it left, is no place to go: its sheet.
    return draft.holder === "elsewhere" ? { kind: "conversation" } : nowhere;
  }
  // Its own place at once where nothing says the conversation holds it: never a read of every turn.
  if (input.elsewhere && !input.known) return nowhere;
  if (input.earlier === null) return nowhere;
  if (input.earlier.loading) return { kind: "wait" };
  if (input.asked === null || input.asked.from !== input.earlier.from)
    return { kind: "read-earlier" };
  return input.asked.seenLoading ? { kind: "unread" } : { kind: "wait" };
}
