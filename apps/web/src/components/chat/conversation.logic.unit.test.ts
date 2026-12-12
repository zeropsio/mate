import {
  engineRun,
  engineRunCardsOfRecords,
  engineThreadOfRecords,
  noteItem,
  personItem,
} from "@t3tools/client-runtime/data/fixtures";
import { USAGE_LIMIT_RESUME_PROMPT } from "@t3tools/shared/userAsk";
import { expect, it } from "vite-plus/test";

import { deriveTimelineEntries, deriveWorkLogEntries } from "../../session-logic";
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

/**
 * A message Claude's weekly limit refused, then the person's Continue on Codex: the engine runs it
 * again in the same card, on the other agent, which answers.
 */
const continuedOnAgent = () => {
  const records = {
    runs: [
      engineRun("thread-ada", 1, {
        agent: { driver: "claudeAgent", switched: false },
        endedAt: started + 2 * second,
        end: { kind: "usage-limit", resetsAt: started + 86_400 * second },
        summary: { items: 2, calls: {}, answerItemId: null, lastItemSeq: 2 },
      }),
      engineRun("thread-ada", 2, {
        agent: { driver: "codex", switched: true },
        trigger: { kind: "wake", cause: "usage-resume", wakeId: null },
        joins: run1 as never,
        queuedAt: started + 600 * second,
        admittedAt: started + 600 * second,
        startedAt: started + 600 * second,
        endedAt: started + 605 * second,
        summary: { items: 1, calls: {}, answerItemId: `${run2}/i/1` as never, lastItemSeq: 3 },
      }),
    ],
    items: [
      personItem(run1, 1, "Greet me", { at: started }),
      noteItem(run1, 2, "You've hit your weekly limit · resets Dec 16, 2am (UTC)", {
        at: started + second,
      }),
      noteItem(run2, 1, "Hi!", { at: started + 602 * second, seq: 3 }),
    ],
  };
  const thread = engineThreadOfRecords(key, records);
  return deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(
      thread?.messages ?? [],
      [],
      deriveWorkLogEntries(thread?.activities ?? []),
    ),
    runCards: engineRunCardsOfRecords(key, records) ?? {},
    isWorking: false,
    activeTurnStartedAt: null,
  });
};

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |     if (card === undefined || wait === undefined || card.runs.at(-1)?.end?.kind === "usage-limit") →     if (card === undefined || wait === undefined || card.runs.at(-1)?.end?.kind !== "usage-limit")
it("CS-ONANOTHER: Work a usage limit held that went on with another agent is picked up when that agent's run started, on that agent, and the work does not repeat the provider's own limit words or a wait; breaks: Codex answers under a limit row that still offers Continue, until the next message", () => {
  const rows = continuedOnAgent();
  expect(
    rows.flatMap((row) => (row.kind === "pause" ? [[row.resumedAt, row.resumedOn]] : [])),
  ).toEqual([[new Date(started + 600 * second).toISOString(), "Codex"]]);
  expect(JSON.stringify(rows)).not.toContain("weekly limit");
  expect(rows.some((row) => row.kind === "event")).toBe(false);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |     const pausedHere = !wentOn && (pause !== null || turn.limitOnly); →     const pausedHere = pause !== null || turn.limitOnly;
it("CS-WENTONHEAD: A card a usage limit held that went on with another agent is drawn as the run it was, its head on that agent, under the pause it was picked up from; breaks: the other agent's answer stands bare under the limit's line, with no head saying which agent wrote it", () => {
  const rows = continuedOnAgent();
  const pauseAt = rows.findIndex((row) => row.kind === "pause");
  const headAt = rows.findIndex((row) => row.kind === "work-line");
  const head = rows[headAt];
  expect([
    pauseAt !== -1 && pauseAt < headAt,
    head?.kind === "work-line" ? head.agent : null,
  ]).toEqual([true, "Codex"]);
});
