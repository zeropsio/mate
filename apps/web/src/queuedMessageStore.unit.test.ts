import { expect, it } from "vite-plus/test";

import { queuedBubbleState, useQueuedMessageStore } from "./queuedMessageStore";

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

// witness: apps/web/src/queuedMessageStore.ts | ...(againAt === undefined ? {} : { againAt }), →
it("RP-QAGAIN: A message no Mate answered keeps when it goes again and the ids it went with; released, it is held no longer; breaks: it never goes by itself, or the Mate that had taken it reads it twice", () => {
  const { enqueue, take, holdAtFront, release } = useQueuedMessageStore.getState();
  const { id } = enqueue("chat", { text: "Ship it" } as unknown as Parameters<typeof enqueue>[1]);
  const taken = take("chat", id)!;
  const sendIds = { messageId: "m1" } as NonNullable<typeof taken.sendIds>;
  holdAtFront("chat", taken, "Couldn't reach it.", sendIds, 5);
  const now = () => useQueuedMessageStore.getState().queuesByThreadKey["chat"]?.[0];
  expect(now()).toMatchObject({ holdUntilUserAction: true, againAt: 5 });
  release("chat", id);
  expect(now()).not.toHaveProperty("againAt");
  expect(now()).not.toHaveProperty("holdUntilUserAction");
  expect(now()?.sendIds).toEqual(sendIds);
});
