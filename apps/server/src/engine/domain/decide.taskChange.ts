/**
 * What HQ is told of a task a person took into a conversation: each change the conversation opens,
 * the task in hand's
 * (`ConversationState.taskInHand`), the task whose brief the agent got last — never one whose brief
 * still waits behind the turn that opened it — so HQ ends the task when it merges. A taken task's
 * brief never goes into a turn under way (`takenBrief`): it starts its own run, so the turn before
 * it, and what it opens, stays the task before's.
 *
 * @module engine/domain/decide.taskChange
 */
import { isMateTaskConversation } from "@t3tools/contracts";

import type { StepBuilder } from "./decide.step.ts";

/** What a `task.change` effect asks HQ: this Mate's change `repo#number` linked to `taskId`. */
export interface TaskChangePayload {
  readonly taskId: string;
  readonly repo: string;
  readonly number: number;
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
 * A change the conversation opened, linked to the task in hand; a conversation no task was taken
 * into links nothing. zcp answers the change open on a branch to every open of it, and
 * each answer asks the link again: HQ takes a link it already holds as done.
 */
export const askTaskChangeLink = (
  b: StepBuilder,
  change: { readonly repo: string; readonly number: number },
): void => {
  const taskId = b.state.taskInHand;
  if (taskId === null) return;
  b.effect("task.change", `${b.state.conversationId}/task-change`, b.state.headSeq, null, {
    taskId,
    repo: change.repo,
    number: change.number,
  } satisfies TaskChangePayload);
};
