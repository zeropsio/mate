/**
 * A task a person takes into a conversation starts its own run. HQ is told when the brief reaches
 * the agent. While the task's chapter lasts, the agent is told its id, which it names on the Draft
 * that does the task's work: only the agent knows which work that is.
 *
 * @module engine/domain/decide.taskChange
 */
import { isMateTaskConversation, startsForPerson, taskIdFrom } from "@t3tools/contracts";

import type { ConversationState, RunRecord } from "./state.ts";
import { chapterOf, takeSent, type Take } from "./takeTable.ts";
import type { StepBuilder } from "./decide.step.ts";
import type { ItemFrom } from "@t3tools/contracts";

/** What a `task.started` effect tells HQ: `taskId`'s brief reached the agent in `conversationId`. */
export interface TaskStartedPayload {
  readonly taskId: string;
  readonly conversationId: string;
  /** The take number its brief came with. */
  readonly take?: number;
}

/**
 * The task a person took whose brief `body` is, in a conversation that is not the Mate's tasks one
 * (where an automated Mate's tasks and their follow-ups are worked, one at a time); none for any
 * other message.
 */
export const takenBrief = (b: StepBuilder, from: ItemFrom | undefined): string | undefined =>
  isMateTaskConversation(b.state.conversationId) ? undefined : taskIdFrom(from);

const takeOfRun = (state: ConversationState, run: RunRecord) =>
  state.takes.find((take) => take.taskId === run.taskId && take.briefSeq <= run.sinceSeq);

/** Automated tasks have no take. A person's run can only act for its own current take. */
export const taskActedFor = (
  state: ConversationState,
  run: RunRecord | undefined,
): string | null => {
  if (run === undefined || run.taskId === null) return null;
  if (isMateTaskConversation(state.conversationId)) return run.taskId;
  const take = takeOfRun(state, run);
  return take?.state === "released" ? null : (take?.taskId ?? null);
};

/**
 * A person's run of a taken task started: its brief, or a press that goes on with a brief that was
 * refused, reached the agent. HQ is told the task's start in this conversation and keeps the first
 * start of the take. A task HQ stopped or put back is told no start.
 */
export const tellTaskStarted = (b: StepBuilder, run: RunRecord): void => {
  if (!startsForPerson(run.trigger)) return;
  const taskId = taskActedFor(b.state, run);
  if (taskId === null || isMateTaskConversation(b.state.conversationId)) return;
  const take = takeOfRun(b.state, run)?.number;
  // Told once per send that began: a brief that goes again begins its task again.
  b.effect("task.started", run.id, run.sendAttempts, null, {
    taskId,
    conversationId: b.state.conversationId,
    ...(take === undefined ? {} : { take }),
  } satisfies TaskStartedPayload);
};

/**
 * The takes once `run`'s turn reaches the agent: a run of a taken task (its brief, or a
 * continuation, which carries its task without the brief) enters that task's chapter; a person's
 * follow-up goes on in the chapter it finds, as the conversation draws it under that task's
 * heading.
 */
export const takesOnSend = (state: ConversationState, run: RunRecord): ReadonlyArray<Take> => {
  if (run.taskId === null) return state.takes;
  return takeSent(state.takes, takeOfRun(state, run));
};

/**
 * The task of the run's chapter, which its turn tells the agent: until another task's run reaches
 * the agent, however many turns later, or HQ stops that task or puts it back. None before the
 * conversation's first Take, in the Mate's tasks conversation, which takes no task in, or for a run
 * that goes on with a task stopped or put back: an earlier task's chapter is not its work's.
 */
export const chapterTask = (
  state: ConversationState,
  run: RunRecord,
): { readonly id: string; readonly title: string | null } | null => {
  if (run.taskId !== null && taskActedFor(state, run) === null) return null;
  const chapter = chapterOf(takesOnSend(state, run));
  return chapter === undefined ? null : { id: chapter.taskId, title: chapter.title };
};
