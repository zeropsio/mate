import { WaitingPointer } from "~/components/chat/WaitingPointer";
import type { PointedCard } from "~/components/chat/waitingPointer.logic";
import { Button } from "~/components/ui/button";
import { ComposerFrame } from "~/components/ui/composer-frame";
import { Text } from "~/components/ui/text";
import { Textarea } from "~/components/ui/textarea";

import { defineFlow } from "./mount";
import { waitingPointerCards } from "./waiting-pointer.fixtures";
import states from "./waiting-pointer.states";

const nothing = () => {};

/**
 * A conversation's end while its Mate works on, the card that waits scrolled away above: the
 * composer, and the pointer over its trailing corner as the conversation places it.
 */
function WaitingPointerView({
  cards,
}: {
  readonly cards: ReadonlyArray<Pick<PointedCard, "key" | "title">>;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col pb-5">
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-4 overflow-hidden pb-6">
        <Text render={<p />} variant="description">
          Checking the sign-in page against the staging build, then the checkout.
        </Text>
        <Text render={<p />} variant="description">
          The order list loads; the totals match the cart.
        </Text>
      </div>
      <div className="relative">
        <div className="pointer-events-none absolute end-0 bottom-full flex max-w-80 justify-end py-2">
          <WaitingPointer cards={cards} onGo={nothing} />
        </div>
        <ComposerFrame className="w-full">
          <Textarea
            aria-label="Ask anything..."
            className="flex-1"
            placeholder="Ask anything..."
            rows={2}
            size="line"
          />
          <Button disabled shape="round" size="sm">
            Send
          </Button>
        </ComposerFrame>
      </div>
    </div>
  );
}

export default defineFlow(states, {
  view: WaitingPointerView,
  frame: "conversation",
  states: {
    none: { cards: waitingPointerCards.none },
    "one-vault": { cards: waitingPointerCards["one-vault"] },
    "two-vault": { cards: waitingPointerCards["two-vault"] },
    "long-title": { cards: waitingPointerCards["long-title"] },
  },
});
