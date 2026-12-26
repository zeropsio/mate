import { expect, it } from "@effect/vitest";
import { ConversationId, runId } from "@t3tools/contracts";

import type { ConversationView, ViewRun } from "../engine/MateEngine.ts";
import { taskReportOf, TASKS_CONVERSATION_ID } from "./ZeropsTasks.ts";

const c = ConversationId.make(TASKS_CONVERSATION_ID);
const task = { kind: "task", taskId: "task-1" } as const;
const limited: ViewRun = {
  id: runId(c, 1),
  ordinal: 1,
  state: "ended",
  trigger: { kind: "person", itemId: `${c}/r/1/i/1` as never },
  principal: task,
  end: { kind: "usage-limit", resetsAt: null },
  endSource: "agent",
  queuedAt: 1,
  admittedAt: 1,
  startedAt: 1,
  endedAt: 2,
  unresponsiveSince: null,
};
const view = (patch: Partial<ConversationView>): ConversationView =>
  ({
    conversationId: c,
    activeRun: null,
    queued: [],
    lastEnded: limited,
    pausedUntil: 9,
    lastAgent: null,
    ...patch,
  }) as ConversationView;

// witness: apps/server/src/zerops/ZeropsTasks.ts | view.usageResumes?.includes(ended.id) === true → view.pausedUntil !== null
it("ZT-LIMITSTOP: A task a usage limit holds is at work until its person stops it, then it was stopped, also while other words wait the limit out; breaks: the task reads as working, or as failed on the limit, after its person stopped it", () => {
  expect(taskReportOf("task-1", view({ usageResumes: [limited.id] }))).toMatchObject({
    state: "working",
  });
  expect(
    taskReportOf("task-1", view({ lastEnded: { ...limited, stopAsked: true } })),
  ).toMatchObject({ state: "failed", detail: "The run was stopped." });
  expect(taskReportOf("task-1", view({ pausedUntil: null }))).toMatchObject({
    detail: "The organization's API key hit its usage limit.",
  });
});
