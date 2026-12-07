/**
 * A task a person takes into a conversation starts its own run. HQ is told when the brief reaches
 * the agent. While the task's chapter lasts, the agent is told its id, which it names on the Draft
 * that does the task's work: only the agent knows which work that is.
 *
 * @module engine/domain/decide.taskChange
 */
import { isMateTaskConversation } from "@t3tools/contracts";

import type { ChapterTask, ConversationState, RunRecord } from "./state.ts";
import type { StepBuilder } from "./decide.step.ts";

/** What a `task.started` effect tells HQ: `taskId`'s brief reached the agent in `conversationId`. */
export interface TaskStartedPayload {
  readonly taskId: string;
  readonly conversationId: string;
}

/**
 * The task a person took whose brief `body` is, in a conversation that is not the Mate's tasks one
 * (where an automated Mate's tasks and their follow-ups are worked, one at a time); none for any
 * other message.
 */
export const takenBrief = (
  b: StepBuilder,
  body: { readonly taskId?: string | undefined } | null | undefined,
): string | undefined =>
  body?.taskId === undefined || isMateTaskConversation(b.state.conversationId)
    ? undefined
    : body.taskId;

/**
 * A run carrying a taken task's brief started: the brief reached the agent, and HQ is told the
 * task's start in this conversation. The run tells it once and HQ keeps the first start of the take.
 */
export const tellTaskStarted = (b: StepBuilder, run: RunRecord): void => {
  if (run.trigger.kind !== "person") return;
  const taskId = takenBrief(b, run.personBody);
  if (taskId === undefined) return;
  b.effect("task.started", run.id, 1, null, {
    taskId,
    conversationId: b.state.conversationId,
  } satisfies TaskStartedPayload);
};

/**
 * The task of the run's chapter: its taken brief's, else the one whose brief last reached the agent
 * (`ConversationState.chapter`) — a person's follow-up goes on with the task taken last, as the
 * conversation draws it under that task's heading, until another task's brief reaches the agent,
 * however many turns later, or HQ stops that task or puts it back. None before the conversation's
 * first Take, or in the Mate's tasks conversation.
 */
export const chapterTask = (state: ConversationState, run: RunRecord): ChapterTask | null => {
  if (isMateTaskConversation(state.conversationId)) return null;
  if (run.taskId === null) return state.chapter;
  // A continuation carries its task without the brief: the chapter it goes on with names it.
  const brief = run.personBody?.task;
  const title =
    brief !== undefined && "title" in brief
      ? brief.title
      : state.chapter?.id === run.taskId
        ? state.chapter.title
        : null;
  return { id: run.taskId, title };
};
