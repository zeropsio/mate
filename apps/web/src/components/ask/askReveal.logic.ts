/**
 * The decision behind taking a person to an ask's card (`askReveal.ts`): what a reveal does next
 * while the card's row may stand in turns the conversation has not read yet.
 */

/** What a reveal does next. */
export type RevealStep =
  /** The row is there: scroll to it, ring its card and focus its first control. */
  | { readonly kind: "show"; readonly index: number }
  /** No row read holds the card, and it has a place of its own (its work's sheet): go there. */
  | { readonly kind: "elsewhere" }
  /** Ask the conversation for its next earlier turns. */
  | { readonly kind: "read-earlier" }
  /** Earlier turns are on their way. */
  | { readonly kind: "wait" }
  /** All of the conversation is read and no row holds the card: it is gone. */
  | { readonly kind: "gone" }
  /** The earlier turns asked for did not come. */
  | { readonly kind: "unread" };

/**
 * The next step of a reveal: the row once it holds the card; else, for a card with a place of its
 * own, that place, never a read back through earlier turns; else the conversation's earlier turns,
 * a page at a time, each asked for once — a page that came back with the turns beginning where they
 * did before was not read; with no earlier turns left, the card is in none of them.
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
  /** The card has a place of its own to go to where no row read holds it. */
  readonly elsewhere: boolean;
}): RevealStep {
  if (input.index >= 0) return { kind: "show", index: input.index };
  if (input.elsewhere) return { kind: "elsewhere" };
  if (input.earlier === null) return { kind: "gone" };
  if (input.earlier.loading) return { kind: "wait" };
  if (input.asked === null || input.asked.from !== input.earlier.from)
    return { kind: "read-earlier" };
  return input.asked.seenLoading ? { kind: "unread" } : { kind: "wait" };
}
