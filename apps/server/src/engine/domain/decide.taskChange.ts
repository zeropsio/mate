/**
 * A task a person takes into a conversation starts its own run. HQ is told when the brief reaches
 * the agent. The conversation owns the task on each lease that its agent acquires.
 *
 * @module engine/domain/decide.taskChange
 */
import { isMateTaskConversation } from "@t3tools/contracts";

import { activeRun, type RunRecord } from "./state.ts";
import { isLive, type StepBuilder } from "./decide.step.ts";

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

/** The task of the run under way, which a lease its agent acquires now is bound with. */
export const taskUnderWay = (b: StepBuilder): string | null => {
  const run = activeRun(b.state);
  return run !== undefined && isLive(run) ? run.taskId : null;
};

/**
 * A run carrying a taken task's brief started: the brief reached the agent, and HQ is told the
 * task's start in this conversation. Told once per run; HQ keeps the first start of a task.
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
