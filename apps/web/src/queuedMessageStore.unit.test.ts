import { expect, it } from "vite-plus/test";

import { queuedBubbleState } from "./queuedMessageStore";

// witness: apps/web/src/queuedMessageStore.ts |           : message.holdUntilUserAction →           : message.heldReason === ""
it("RP-QHELD: A message a Stop held says it waits for the person, one behind it waits for the message above, and one held for a reason says the reason; breaks: a held message shows a clock as if it would still go by itself", () => {
  const line = (
    message: { holdUntilUserAction: boolean; heldReason?: string },
    isNext: boolean,
    heldAhead = false,
  ) => queuedBubbleState({ message, isNext, heldAhead, blockedByAnswer: false }).line?.text ?? null;
  expect([
    line({ holdUntilUserAction: true }, true),
    line({ holdUntilUserAction: true }, false, true),
    line({ holdUntilUserAction: true, heldReason: "No room" }, true),
    line({ holdUntilUserAction: false }, true),
  ]).toEqual(["Waits for you to send it", "Waits for the message above", "No room", null]);
});
