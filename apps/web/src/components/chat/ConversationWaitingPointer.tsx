/**
 * The open conversation's pointer over its foot (`WaitingPointer`), at the composer's trailing
 * corner, fed with the vault values that wait on the reader here (`useWaitingCards`); a press shows the card
 * (`showWaitingCard`).
 */
import { useCallback } from "react";

import { showWaitingCard, useWaitingCards } from "./conversationCards";
import { WaitingPointer } from "./WaitingPointer";

export function ConversationWaitingPointer({
  bottom,
  ...source
}: Parameters<typeof useWaitingCards>[0] & {
  /** How far over the list's foot it stands: over all that stands over the composer. */
  readonly bottom: number;
}) {
  const cards = useWaitingCards(source);
  const { threadKey } = source;
  const onGo = useCallback(
    (key: string) => {
      const card = cards.find((each) => each.key === key);
      if (card !== undefined) showWaitingCard(card, threadKey);
    },
    [cards, threadKey],
  );
  // At the composer's trailing corner, inside the conversation's column; clear of the way back to
  // the end where that stands at the window's edge (`ScrollToEndButton`).
  return (
    <div
      className="pointer-events-none absolute z-30 flex max-w-80 justify-end py-2"
      style={{ bottom: bottom + 4, right: "max(calc(50% - 24rem), 3.5rem)" }}
    >
      <WaitingPointer cards={cards} onGo={onGo} />
    </div>
  );
}
