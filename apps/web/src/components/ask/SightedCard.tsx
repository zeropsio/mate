import type { ReactNode } from "react";

/**
 * A card that may wait on the person, drawn whole in the conversation: what a Needs you row takes
 * the person to (`showAskInConversation`), found by `cardId`.
 */
export function SightedCard({
  cardId,
  children,
}: {
  readonly cardId: string;
  readonly children: ReactNode;
}) {
  return (
    <div data-ask-density="full" data-ask-id={cardId}>
      {children}
    </div>
  );
}
