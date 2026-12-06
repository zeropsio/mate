import type { ReactNode } from "react";

import { useReportAskOnScreen } from "./askReveal";

/**
 * A card that may wait on the person, drawn whole in the conversation: it says where it stands
 * against the view under `cardId`, for the indicator above the composer, and is what a row of the
 * indicator's list takes the person to (`showAskInConversation`).
 */
export function SightedCard({
  cardId,
  children,
}: {
  readonly cardId: string;
  readonly children: ReactNode;
}) {
  const report = useReportAskOnScreen(cardId);
  return (
    <div data-ask-density="full" data-ask-id={cardId} ref={report}>
      {children}
    </div>
  );
}
