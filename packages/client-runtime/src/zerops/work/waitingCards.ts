/**
 * The indicator above the composer: which cards of the open conversation wait on the person, who
 * waits, and where the next one out of view stands. Everything that waits sits in its work's card;
 * the indicator only counts those cards and points the way, quiet while every one is in view. It
 * keeps its place and its size whatever the scroll: only which way it points and its ink change.
 */

/** Where a card stands against the conversation's view: above it, in it, or below it. */
export type CardSide = "above" | "here" | "below";

/** A wait whose card may stand in the open conversation. */
export interface WaitSource<Who extends { readonly id: string }> {
  readonly key: string;
  /** Who waits: the Mate or crewmate whose card asks. */
  readonly who: Who;
  /** The work's title. */
  readonly title: string;
  /** The one act it needs (Accept, Merge, Answer, Fix). */
  readonly need: string;
  /** When it began to wait (ISO time): its order among cards the conversation has not read yet. */
  readonly since: string;
  /**
   * The conversations that hold its card, as its Work row lists them; `null` before HQ sent it, `[]`
   * where the row names none.
   */
  readonly conversations: ReadonlyArray<string> | null;
  /**
   * It has no card in the conversation (a failed release, gone to through its own sheet): it
   * counts, but never stands out of view, so it lights nothing and is never the next card.
   */
  readonly cardless?: true | undefined;
}

export interface WaitingCardsInput<Who extends { readonly id: string }> {
  /** The open conversation, and whether it is its Mate's main one. */
  readonly conversation: { readonly id: string; readonly main: boolean };
  readonly waits: ReadonlyArray<WaitSource<Who>>;
  /** Where each card was last seen against the view, by its wait's key. */
  readonly sides: Readonly<Record<string, CardSide>>;
  /**
   * The waits' keys as the conversation draws their cards, top to bottom, and inside one card in
   * its pieces' order. A wait whose card the read turns do not hold is not listed.
   */
  readonly order: ReadonlyArray<string>;
}

export interface WaitingCard<Who extends { readonly id: string }> {
  readonly key: string;
  readonly who: Who;
  readonly title: string;
  readonly need: string;
  readonly side: CardSide;
  /** The list's marked row: its first, the newest wait, which the person meets next. */
  readonly marked: boolean;
}

/** One face per asker; `off` wears the attention dot: one of its cards is out of view. */
export interface WaitingFace<Who extends { readonly id: string }> {
  readonly who: Who;
  readonly off: boolean;
}

export interface WaitingCards<Who extends { readonly id: string }> {
  readonly count: number;
  /** The waiting cards, newest first: the list's rows. */
  readonly cards: ReadonlyArray<WaitingCard<Who>>;
  readonly faces: ReadonlyArray<WaitingFace<Who>>;
  /** The list's first card out of view and which way it lies; `null` while all are in view. */
  readonly next: { readonly key: string; readonly way: "up" | "down" } | null;
}

/**
 * What the indicator shows, or `null` when nothing waits here. A wait is this conversation's where
 * its Work row lists the conversation, or, where the row lists none or HQ has not sent it, where this
 * is its Mate's main conversation: which turns are read never changes what counts. A card the
 * conversation draws counts here too, whatever its row lists. The faces and
 * the list run from the conversation's foot up, newest first: cards bottom to top, pieces inside a
 * card from the last; a card in turns not read yet comes after them all, the newest first, and
 * counts as above the view. The first row is marked: the wait the person meets next.
 */
export function waitingCards<Who extends { readonly id: string }>(
  input: WaitingCardsInput<Who>,
): WaitingCards<Who> | null {
  const { conversation, sides } = input;
  const position = new Map(input.order.map((key, index) => [key, index]));
  const seen = new Set<string>();
  const ordered = input.waits
    .filter(({ key, conversations }) => {
      if (seen.has(key)) return false;
      seen.add(key);
      if (position.has(key)) return true;
      return conversations === null || conversations.length === 0
        ? conversation.main
        : conversations.includes(conversation.id);
    })
    .map((wait) => ({ ...wait, at: position.get(wait.key) ?? -1, since: Date.parse(wait.since) }))
    .sort(
      (left, right) =>
        right.at - left.at || right.since - left.since || left.key.localeCompare(right.key),
    );
  if (ordered.length === 0) return null;
  const cardless = new Set(ordered.flatMap((wait) => (wait.cardless ? [wait.key] : [])));
  const sideOf = (key: string): CardSide => (cardless.has(key) ? "here" : (sides[key] ?? "above"));
  const away = ordered.find(({ key }) => sideOf(key) !== "here");
  const cards = ordered.map(({ key, who, title, need }, index): WaitingCard<Who> => ({
    key,
    who,
    title,
    need,
    side: sideOf(key),
    marked: index === 0,
  }));
  const faces: Array<WaitingFace<Who>> = [];
  for (const card of cards) {
    const off = card.side !== "here";
    const at = faces.findIndex((face) => face.who.id === card.who.id);
    if (at < 0) faces.push({ who: card.who, off });
    else if (off) faces[at] = { who: faces[at]!.who, off };
  }
  return {
    count: cards.length,
    cards,
    faces,
    next:
      away === undefined
        ? null
        : { key: away.key, way: sideOf(away.key) === "below" ? "down" : "up" },
  };
}
