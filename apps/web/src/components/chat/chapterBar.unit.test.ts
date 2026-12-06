import { MessageId, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import { taskBarCard } from "../zerops/taskCardSight";
import { deriveMessagesTimelineRows, rowChapters } from "./MessagesTimeline.logic";

const at = (time: string) => `2026-03-02T${time}:00.000Z`;

/** A task's brief, the person's own question, or the Mate's answer in its turn. */
const message = (
  id: string,
  time: string,
  fields: {
    readonly task?: { readonly id: string; readonly title: string };
    readonly asks?: string;
    readonly turn?: string;
  },
): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(time),
  message: {
    id: MessageId.make(id),
    role: fields.turn === undefined ? "user" : "assistant",
    text: fields.task?.title ?? fields.asks ?? "Done: the footer shows the opening hours.",
    turnId: fields.turn === undefined ? null : TurnId.make(fields.turn),
    streaming: false,
    createdAt: at(time),
    updatedAt: at(time),
    ...(fields.task === undefined
      ? {}
      : {
          task: { kind: "board", putBy: "u-rhea", title: fields.task.title },
          taskId: fields.task.id,
        }),
  },
});

const hours = { id: "t-hours", title: "Show opening hours" };
const tips = { id: "t-tips", title: "Show care tips" };

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |       current = taskId === undefined ? null : (tasks.get(taskId) ?? null); →       if (taskId !== undefined) current = tasks.get(taskId) ?? null;
it("CS+1: The bar over a conversation names the task whose chapter the top of the view stands in, and none while that chapter's card is at the top or over a turn no task opened; breaks: a question asked after a task's turn stands under that task's bar, or scrolled into an older chapter the bar names a newer task", () => {
  const rows = deriveMessagesTimelineRows({
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries: [
      message("brief-hours", "10:00", { task: hours }),
      message("answer-hours", "10:05", { turn: "turn-hours" }),
      message("brief-tips", "11:00", { task: tips }),
      message("answer-tips", "11:05", { turn: "turn-tips" }),
      message("question", "12:00", { asks: "Which browsers do we support?" }),
      message("answer-question", "12:01", { turn: "turn-question" }),
    ],
  });
  const chapters = rowChapters(rows).map((chapter) =>
    chapter === null
      ? { chapter: null, head: false }
      : { chapter: chapter.task.taskId, head: chapter.head },
  );
  // Each row 100 px tall, one under the other: the view's top stands in the row it is named by.
  const named = (id: string) =>
    taskBarCard(
      chapters,
      (index) => index * 100,
      rows.findIndex((row) => row.id === id) * 100 + 50,
    );
  expect({
    hoursCard: named("brief-hours"),
    hoursAnswer: named("answer-hours"),
    tipsCard: named("brief-tips"),
    tipsAnswer: named("answer-tips"),
    question: named("question"),
    questionAnswer: named("answer-question"),
  }).toEqual({
    hoursCard: null,
    hoursAnswer: "t-hours",
    tipsCard: null,
    tipsAnswer: "t-tips",
    question: null,
    questionAnswer: null,
  });
});
