import { MessageId, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import {
  deriveMessagesTimelineRows,
  endArrivals,
  historicalInsertions,
  holdsPlace,
  idleSeamDrops,
  type MessagesTimelineRow,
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

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |     if (next === undefined || next.kind === "notice" || idle(next)) drops.push(index); →     if (idle(next)) drops.push(index);
it("CS14: A line of time, a day's or a pause's, stands only before a row it dates: one whose entry drew no row, left last or with only the end's notices after it, is not drawn; breaks: a conversation ends in a date line with nothing under it", () => {
  const day = (id: string): MessagesTimelineRow => ({
    kind: "seam",
    id: `seam:day:${id}`,
    createdAt: at("09:00"),
    seam: "day",
  });
  const waits: MessagesTimelineRow = {
    kind: "mate-wait",
    id: "mate-wait",
    createdAt: at("09:01"),
    awaited: [],
  };
  const notice: MessagesTimelineRow = {
    kind: "notice",
    id: "notice:branch-changed",
    createdAt: at("09:02"),
    noticeId: "branch-changed",
  };
  expect(idleSeamDrops([day("a"), waits, day("b")])).toEqual([2]);
  expect(idleSeamDrops([day("a"), waits, day("b"), notice])).toEqual([2]);
  expect(idleSeamDrops([day("a"), day("b"), waits])).toEqual([0]);
  expect(idleSeamDrops([day("a"), waits])).toEqual([]);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |   return gap === -1 || drawn.findIndex((candidate) => candidate.id === row.id) > gap; →   return gap === -1 || drawn.findIndex((candidate) => candidate.id === row.id) < gap;
it("CS+1: When earlier turns land above the conversation, the row that holds the reader's place is the first row in sight of the turns already read: never a day line, which moves to where its day begins, nor a row kept above where the earlier turns go, which joins its turn far above; breaks: the reader is thrown thousands of pixels, following a day line or a kept approval to where it now stands", () => {
  const seam = (id: string, kind: "day" | "earlier"): MessagesTimelineRow => ({
    kind: "seam",
    id,
    createdAt: at("09:00"),
    seam: kind,
  });
  const row = (id: string): MessagesTimelineRow => ({
    kind: "mate-wait",
    id,
    createdAt: at("09:01"),
    awaited: [],
  });
  const kept = row("approval-kept");
  const earlier = seam("seam:earlier", "earlier");
  const day = seam("seam:day:2026-3-2", "day");
  const read = row("read-first");
  const below = row("read-second");
  const drawn = [kept, earlier, day, read, below];
  expect(
    [kept, earlier, day, read, below].map((candidate) => holdsPlace(candidate, drawn)),
  ).toEqual([false, false, false, true, true]);
  expect([day, read].map((candidate) => holdsPlace(candidate, [day, read]))).toEqual([false, true]);
});
