/**
 * The open conversation's pointer over its foot (`WaitingPointer`), at the composer's trailing
 * corner, fed with the vault values that wait on the reader here (`useWaitingCards`) and which way the next card
 * lies (`useCardWay`); a press shows that card (`showWaitingCard`), the next press the one after.
 */
import type { LegendListRef } from "@legendapp/list/react";
import { type RefObject, useState } from "react";

import { showWaitingCard, useCardWay, useWaitingCards } from "./conversationCards";
import { nextWaitingCard } from "./waitingPointer.logic";
import { WaitingPointer } from "./WaitingPointer";

export function ConversationWaitingPointer({
  bottom,
  listRef,
  ...source
}: Parameters<typeof useWaitingCards>[0] & {
  /** How far over the list's foot it stands: over all that stands over the composer. */
  readonly bottom: number;
  /** The conversation's list, whose rows say where a card it does not hold lies. */
  readonly listRef: RefObject<LegendListRef | null>;
}) {
  const cards = useWaitingCards(source);
  // The card the last press went to: the next press goes to the one after it.
  const [went, setWent] = useState<string | null>(null);
  const next = nextWaitingCard(cards, went);
  const way = useCardWay(next, listRef, bottom);
  // At the composer's trailing corner, inside the conversation's column; clear of the way back to
  // the end where that stands at the window's edge (`ScrollToEndButton`). A card shown lands clear
  // of it (`data-waiting-pointer`, read by the reveal).
  return (
    <div
      className="pointer-events-none absolute z-30 flex max-w-80 justify-end py-2"
      data-waiting-pointer=""
      style={{ bottom: bottom + 4, right: "max(calc(50% - 24rem), 3.5rem)" }}
    >
      <WaitingPointer
        count={cards.length}
        next={next}
        onGo={() => {
          if (next === undefined) return;
          setWent(next.key);
          showWaitingCard(next, source.threadKey);
        }}
        way={way}
      />
    </div>
  );
}
