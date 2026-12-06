import { WaitingIndicator } from "~/components/chat/WaitingIndicator";
import { Button } from "~/components/ui/button";
import { ComposerFrame } from "~/components/ui/composer-frame";
import { Textarea } from "~/components/ui/textarea";

import { defineFlow } from "./mount";
import { waitingIndicatorStates, type WaitingIndicatorFixture } from "./waiting-indicator.fixtures";
import states from "./waiting-indicator.states";

const WIDE = "flex min-h-0 flex-1 flex-col pb-5";
const NARROW = `${WIDE} mx-auto w-90`;
const CONVERSATION = { id: "lark-main", main: true } as const;
const nothing = () => {};

/** A conversation's end at rest: its last rows, and the composer with the indicator over its right end. */
function WaitingIndicatorView({
  rows,
  waits,
  sides,
  drawn,
  open,
  narrow,
}: WaitingIndicatorFixture) {
  return (
    <div className={narrow ? NARROW : WIDE}>
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-4 overflow-hidden pb-13">
        {rows.map(({ key, element }) => (
          <div key={key}>{element}</div>
        ))}
      </div>
      <div className="relative">
        <div className="absolute inset-x-0 bottom-full mb-2">
          <WaitingIndicator
            conversation={CONVERSATION}
            defaultOpen={open}
            onGo={nothing}
            order={drawn ?? waits.map(({ key }) => key)}
            sides={sides}
            waits={waits}
          />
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
  view: WaitingIndicatorView,
  frame: "conversation",
  states: waitingIndicatorStates,
});
