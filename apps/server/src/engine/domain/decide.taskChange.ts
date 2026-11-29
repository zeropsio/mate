/**
 * What HQ is told of a task a person took into a conversation: when its brief reached the agent
 * and which change the agent opened for it. A taken brief starts its own run. The link uses the
 * task of a bound lease on the change's branch or, without one, the opening run's task.
 *
 * @module engine/domain/decide.taskChange
 */
import { isMateTaskConversation, type TurnHandle } from "@t3tools/contracts";
import { leaseMayBeOf } from "@t3tools/shared/hqChanges";

import { activeRun, runOfTurn, type RunRecord } from "./state.ts";
import { isLive, type StepBuilder } from "./decide.step.ts";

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

/**
 * A change the conversation opened, linked to the task of the lease that holds its repository and
 * branch, else to the task of the run whose turn opened it. zcp answers the change open on a
 * branch to every open of it, and each answer asks the link again: HQ takes a link it already
 * holds as done.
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
  const held =
    change.branch === undefined
      ? undefined
      : b.state.leases.find(
          ({ lease }) => lease.branch === change.branch && leaseMayBeOf(lease.repo, change),
        );
  const taskId = held?.taskId ?? runOfTurn(b.state, change.turn)?.taskId ?? null;
  if (taskId === null) return;
  b.effect("task.change", `${b.state.conversationId}/task-change`, b.state.headSeq, null, {
    taskId,
    repo: change.repo,
    number: change.number,
  } satisfies TaskChangePayload);
};
