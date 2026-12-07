import { MessageId, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import {
  deriveMessagesTimelineRows,
  endArrivals,
  historicalInsertions,
} from "./MessagesTimeline.logic";

const at = (time: string) => `2026-03-02T${time}:00.000Z`;

/** The person's message, or the Mate's answer in its turn. */
const message = (id: string, time: string, turn?: string): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(time),
  message: {
    id: MessageId.make(id),
    role: turn === undefined ? "user" : "assistant",
    text:
      turn === undefined ? "Add the opening hours to the footer." : "Done: the footer shows them.",
    turnId: turn === undefined ? null : TurnId.make(turn),
    streaming: false,
    createdAt: at(time),
    updatedAt: at(time),
  },
});

/** The conversation's row ids, with the branch-changed notice standing at its end. */
const order = (timelineEntries: ReadonlyArray<TimelineEntry>) =>
  deriveMessagesTimelineRows({
    isWorking: false,
    activeTurnStartedAt: null,
    timelineEntries,
    notices: ["branch-changed"],
  }).map((row) => row.id);

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |   const tail = previous.findLast((id) => !id.startsWith(NOTICE_ROW)); →   const tail = previous.at(-1);
it("CS12: A message sent while a notice stands at the conversation's end arrives at the end, above the notice, and never joins as history; breaks: the sent message is placed in one frame and the column jumps instead of gliding", () => {
  const before = order([message("asks", "10:00"), message("answer", "10:05", "turn-1")]);
  const after = order([
    message("asks", "10:00"),
    message("answer", "10:05", "turn-1"),
    message("sent", "10:20"),
  ]);
  expect({
    history: [...historicalInsertions(before, after)],
    arrivals: [...endArrivals(before, after)],
  }).toEqual({ history: [], arrivals: ["sent"] });
});
