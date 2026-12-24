import { WaitingPointer } from "~/components/chat/WaitingPointer";
import type { CardSide, PointedCard, PointerWay } from "~/components/chat/waitingPointer.logic";
import { Button } from "~/components/ui/button";
import { ComposerFrame } from "~/components/ui/composer-frame";
import { Text } from "~/components/ui/text";
import { Textarea } from "~/components/ui/textarea";

import { defineFlow } from "./mount";
import { waitingPointerFixtures } from "./waiting-pointer.fixtures";
import states from "./waiting-pointer.states";

const nothing = () => {};

/**
 * A conversation's end while its Mate works on, the card that waits scrolled away above: the
 * composer, and the pointer over its trailing corner as the conversation places it.
 */
function WaitingPointerView({
  count,
  next,
  seen = null,
  way,
}: {
  readonly count: number;
  readonly next: Pick<PointedCard, "key" | "title"> | undefined;
  readonly seen?: CardSide | null;
  readonly way: PointerWay;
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
          <WaitingPointer count={count} next={next} onGo={nothing} seen={seen} way={way} />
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
  states: waitingPointerFixtures,
});
