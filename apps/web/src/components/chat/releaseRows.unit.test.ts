import { MessageId, TurnId } from "@t3tools/contracts";
import type { ReleaseEndedEvent } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";
import { turnRunCards } from "./__fixtures__/runCards";

// Wren's production went live at v0.1.15 while Wren worked on the next ask.
const at = (time: string) => `2026-12-10T${time}.000Z`;

const said = (id: string, time: string, turn?: string): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(time),
  message: {
    id: MessageId.make(id),
    role: turn === undefined ? "user" : "assistant",
    text: turn === undefined ? `Asked ${id}` : `Answered ${id}`,
    turnId: turn === undefined ? null : TurnId.make(turn),
    streaming: false,
    createdAt: at(time),
    updatedAt: at(time),
  },
});

const live: ReleaseEndedEvent = {
  key: "release-ended:v0.1.15:live",
  tag: "v0.1.15",
  outcome: "live",
  taggedAt: at("10:20:30"),
  endedAt: at("10:22:00"),
  cause: undefined,
  stillRuns: undefined,
};

const entries: ReadonlyArray<TimelineEntry> = [
  said("ask-1", "10:20:00"),
  { id: `zerops:${live.key}`, kind: "release-ended", createdAt: live.endedAt, event: live },
  said("answer-1", "10:25:00", "turn-1"),
];

// witness: apps/web/src/components/chat/timelineRows/record.logic.ts |         rows.push(line); →         push({ kind: "event", key: line.id, at: line.createdAt, event: line.event });
it("CS-RELEASE-UNFOLDED: A release that went live while a turn ran stands as its own line after that turn, never inside the turn's folded work; breaks: production's newest version is hidden in a fold and the last visible release line names an older one", () => {
  const rows = deriveMessagesTimelineRows({
    runCards: turnRunCards(entries),
    isWorking: false,
    activeTurnStartedAt: null,
    timelineEntries: entries,
  });
  expect(
    rows.flatMap((row) =>
      row.kind === "event" && row.event.type === "release" ? [row.event.event.tag] : [],
    ),
  ).toEqual(["v0.1.15"]);
});
