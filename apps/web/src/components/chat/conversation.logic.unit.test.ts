import {
  engineRun,
  engineRunCardsOfRecords,
  engineThreadOfRecords,
  noteItem,
  personItem,
} from "@t3tools/client-runtime/data/fixtures";
import { expect, it } from "vite-plus/test";

import { deriveTimelineEntries } from "../../session-logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";

const key = { environmentId: "env-ada", conversationId: "thread-ada" };
const run1 = "thread-ada/r/1";
const run2 = "thread-ada/r/2";
const second = 1_000;
const started = engineRun("thread-ada", 1).startedAt ?? 0;

/**
 * A message the engine queued behind a working run (an agent that takes it only after its turn):
 * the run answers, then the message's own run answers it. `answerOpensAt` is when the first
 * answer's words began, before or after the person wrote at 5 s.
 */
const messagesInOrder = (answerOpensAt: number) => {
  const records = {
    runs: [
      engineRun("thread-ada", 1, {
        endedAt: started + 20 * second,
        summary: { items: 2, calls: {}, answerItemId: `${run1}/i/2` as never, lastItemSeq: 2 },
      }),
      engineRun("thread-ada", 2, {
        queuedAt: started + 5 * second,
        admittedAt: started + 21 * second,
        startedAt: started + 21 * second,
        endedAt: started + 40 * second,
        summary: { items: 2, calls: {}, answerItemId: `${run2}/i/2` as never, lastItemSeq: 2 },
      }),
    ],
    items: [
      personItem(run1, 1, "Write eight ideas", { at: started }),
      noteItem(run1, 2, "Eight ideas", { at: started + answerOpensAt * second }),
      personItem(run2, 1, "Title each in bold", {
        at: started + 5 * second,
        delivery: { state: "delivered", at: started + 21 * second },
      }),
      noteItem(run2, 2, "Eight titled ideas", { at: started + 30 * second }),
    ],
  };
  const thread = engineThreadOfRecords(key, records);
  const rows = deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(thread?.messages ?? [], [], []),
    runCards: engineRunCardsOfRecords(key, records) ?? {},
    isWorking: false,
    activeTurnStartedAt: null,
  });
  return rows.flatMap((row) => (row.kind === "message" ? [row.message.text] : []));
};

// witness: apps/web/src/components/chat/conversation.logic.ts | ? spanByTurnId.get(card) → ? undefined
it("CS-TAKENPLACE: A message sent while the Mate worked settles in the card the engine queued it behind, above that run's answer, whether or not the answer's words had begun; breaks: on an agent already writing its answer the message settles under that answer, between the two replies, while on another it stands above both", () => {
  const settled = ["Write eight ideas", "Title each in bold", "Eight ideas", "Eight titled ideas"];
  expect(messagesInOrder(8)).toEqual(settled);
  expect(messagesInOrder(2)).toEqual(settled);
});
