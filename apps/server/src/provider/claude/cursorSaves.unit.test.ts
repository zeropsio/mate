import { ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { makeCursorSaves } from "./cursorSaves.ts";

const thread = ThreadId.make("c/s/1");

// witness: apps/server/src/provider/claude/cursorSaves.ts | return HOLDS_MESSAGE.has(event.type) && unsaved.delete(event.threadId); → return false;
it("PV-FIRSTTURNSAVED: A Claude session is written down once inside its first turn, when its transcript holds the person's message, and at each turn's end; breaks: a crash in the first turn, or while its question waits, leaves an agent that remembers nothing of the conversation", () => {
  const saves = makeCursorSaves();
  const at = (
    type:
      | "thread.started"
      | "item.started"
      | "item.completed"
      | "user-input.requested"
      | "turn.completed",
  ) => saves({ type, threadId: thread });
  expect(at("thread.started")).toBe(false);
  expect(at("item.started")).toBe(false);
  expect(at("user-input.requested")).toBe(true);
  expect(at("item.completed")).toBe(false);
  expect(at("turn.completed")).toBe(true);
  expect(at("item.completed")).toBe(false);
});
