/**
 * What HQ is told of a task a person took into a conversation: when its brief reached the agent
 * and, for an older zcp that gives no opening receipt for the task, which change it opened.
 * A taken brief starts its own run.
 *
 * @module engine/domain/decide.taskChange
 */
import { isMateTaskConversation, type TurnHandle } from "@t3tools/contracts";
import { leaseMayBeOf } from "@t3tools/shared/hqChanges";

import { runOfTurn, type ConversationState, type RunRecord } from "./state.ts";
import type { StepBuilder } from "./decide.step.ts";

/** What a `task.change` effect asks HQ: this Mate's change `repo#number` linked to `taskId`. */
export interface TaskChangePayload {
  readonly taskId: string;
  readonly repo: string;
  readonly number: number;
}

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

/** The task to give the provider for a run or a continuation of its work. */
export const takenTaskOfRun = (state: ConversationState, run: RunRecord): string | null =>
  isMateTaskConversation(state.conversationId)
    ? null
    : (run.taskId ?? run.preparedTakenTask ?? null);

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

/**
 * The task of the run's chapter: its taken brief, else that of the latest run before
 * it whose brief reached the agent — a person's follow-up goes on with the task taken last, as the
 * conversation draws it under that task's heading. None before the conversation's first Take, or
 * once that run has left the state.
 */
export const chapterTask = (state: ConversationState, run: RunRecord): string | null => {
  if (isMateTaskConversation(state.conversationId)) return null;
  if (run.taskId !== null) return run.taskId;
  let latest: RunRecord | undefined;
  for (const other of Object.values(state.runs)) {
    if (other.taskId === null || other.turn === null || other.ordinal >= run.ordinal) continue;
    if (latest === undefined || other.ordinal > latest.ordinal) latest = other;
  }
  return latest?.taskId ?? null;
};

/**
 * A change an older zcp opened that no lease bound with a task covers — work on a dev pair,
 * another repository's lease of its branch, or a lease no taken task's run acquired — linked to
 * the task of the chapter whose turn opened it. A lease bound with a task leaves the link to zcp: its
 * open carries that task, and a tell answered after the open links the change already open. zcp
 * answers the change open on a branch to every open of it, and each answer asks the link again:
 * HQ takes a link it already holds as done, and refuses a change another task holds.
 */
export const askTaskChangeLink = (
  b: StepBuilder,
  change: {
    readonly turn: TurnHandle;
    readonly hq: string;
    readonly appId: string;
    readonly repo: string;
    readonly number: number;
    readonly branch?: string;
  },
): void => {
  if (isMateTaskConversation(b.state.conversationId)) return;
  const tasked =
    change.branch !== undefined &&
    b.state.leases.some(
      ({ lease, taskId }) =>
        taskId !== null && lease.branch === change.branch && leaseMayBeOf(lease.repo, change),
    );
  if (tasked) return;
  const run = runOfTurn(b.state, change.turn);
  if (run === undefined) return;
  const taskId =
    run.preparedTakenTask === undefined ? chapterTask(b.state, run) : run.preparedTakenTask;
  if (taskId === null) return;
  b.effect("task.change", `${b.state.conversationId}/task-change`, b.state.headSeq, null, {
    taskId,
    repo: change.repo,
    number: change.number,
  } satisfies TaskChangePayload);
};
