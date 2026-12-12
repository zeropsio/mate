import {
  engineRun,
  engineRunCardsOfRecords,
  engineThreadOfRecords,
  noteItem,
  personItem,
} from "@t3tools/client-runtime/data/fixtures";
import { USAGE_LIMIT_RESUME_PROMPT } from "@t3tools/shared/userAsk";
import { expect, it } from "vite-plus/test";

import { deriveTimelineEntries } from "../../session-logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";

const key = { environmentId: "env-ada", conversationId: "thread-ada" };
const run1 = "thread-ada/r/1";
const run2 = "thread-ada/r/2";
const second = 1_000;
const started = engineRun("thread-ada", 1).startedAt ?? 0;

/**
 * A run Claude's session limit refused before it did anything: its only words are the limit's
 * notice, and its end a failure with no cause; then the server's resume message runs it again.
 */
const refusedThenResumed = () => {
  const records = {
    runs: [
      engineRun("thread-ada", 1, {
        endedAt: started + 2 * second,
        end: { kind: "failed", reason: "The turn failed.", next: null },
        summary: { items: 2, calls: {}, answerItemId: `${run1}/i/2` as never, lastItemSeq: 2 },
      }),
      engineRun("thread-ada", 2, {
        queuedAt: started + 3_600 * second,
        admittedAt: started + 3_600 * second,
        startedAt: started + 3_600 * second,
        endedAt: started + 3_620 * second,
        summary: { items: 2, calls: {}, answerItemId: `${run2}/i/2` as never, lastItemSeq: 2 },
      }),
    ],
    items: [
      personItem(run1, 1, "Read server.js", { at: started }),
      noteItem(run1, 2, "You've hit your session limit · resets 11am (UTC)", {
        at: started + second,
      }),
      personItem(run2, 1, USAGE_LIMIT_RESUME_PROMPT, { at: started + 3_600 * second }),
      noteItem(run2, 2, "server.js hands each request to its route.", {
        at: started + 3_610 * second,
      }),
    ],
  };
  const thread = engineThreadOfRecords(key, records);
  return deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(thread?.messages ?? [], [], []),
    runCards: engineRunCardsOfRecords(key, records) ?? {},
    isWorking: false,
    activeTurnStartedAt: null,
  });
};

// witness: apps/web/src/components/chat/conversation.logic.ts |       live || refusal.limit !== null →       live
it("CS-LIMIT-ONCE: A run a usage limit refused is told once, by its pause, which says when the work was picked up again; breaks: the refusal reads as a failed turn, its limit notice as the Mate's words, and the reset as a row of its own", () => {
  const rows = refusedThenResumed();
  expect(rows.filter((row) => row.kind === "pause").map((row) => row.resumedAt !== null)).toEqual([
    true,
  ]);
  expect(rows.some((row) => row.kind === "event")).toBe(false);
  expect(rows.flatMap((row) => (row.kind === "message" ? [row.message.text] : []))).not.toContain(
    "You've hit your session limit · resets 11am (UTC)",
  );
});
