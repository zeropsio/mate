/**
 * A conversation binds each pool lease its agent acquires, with the task of the run that acquired
 * it, and tells zcp that task. An archive gives back the first lease still bound.
 *
 * @module engine/domain/decide.lease
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  type EffectOutcome,
  LeaseAlias,
  LeaseReleaseResult,
  LeaseTaskRefusal,
  type RunId,
  TrimmedNonEmptyString,
} from "@t3tools/contracts";

import type { Command, HeldTask } from "./command.ts";
import { isLive, type StepBuilder } from "./decide.step.ts";
import { activeRun, workingLease, type ConversationState, type RunRecord } from "./state.ts";

/** A named acquire can finish after another run has started. */
const acquiringRun = (state: ConversationState, providerTurnId: string | undefined) => {
  if (providerTurnId !== undefined) {
    return Object.values(state.runs).findLast((run) => run.providerTurnId === providerTurnId);
  }
  const run = activeRun(state);
  return run !== undefined && isLive(run) ? run : undefined;
};

const recordChangeRefusal = (b: StepBuilder, runId: RunId | null, reason: string) => {
  b.recordClosedItem({ kind: "marker", marker: { kind: "change.refused", reason } }, runId);
};

const refuseOtherTask = (
  b: StepBuilder,
  run: RunRecord | undefined,
  heldTasks: ReadonlyArray<HeldTask> | undefined,
): boolean => {
  if (run === undefined || run.taskId === null) return false;
  const other = heldTasks?.find(({ taskId }) => taskId !== run.taskId);
  if (other === undefined) return false;
  // The person knows a task by its title, never by its id.
  recordChangeRefusal(
    b,
    run.id,
    other.title === null
      ? "This work went onto the branch of another task."
      : `This work went onto the branch of "${other.title}".`,
  );
  return true;
};

export const reuseLease = (
  b: StepBuilder,
  command: Extract<Command, { readonly _tag: "LeaseReused" }>,
): void => {
  refuseOtherTask(b, acquiringRun(b.state, command.providerTurnId), command.heldTasks);
};

/**
 * A lease binds the conversation with its task: the one it carries over from its group's lease
 * that ended (`task`), else the task of the run that acquired it. A lease already
 * bound under its alias binds nothing again.
 */
export const bindLease = (
  b: StepBuilder,
  command: Extract<Command, { readonly _tag: "BindLease" }>,
): void => {
  if (b.state.leases.some(({ lease }) => lease.alias === command.lease.alias)) return;
  const run =
    command.task === undefined ? acquiringRun(b.state, command.providerTurnId) : undefined;
  if (refuseOtherTask(b, run, command.heldTasks)) return;
  const taskId = command.task === undefined ? (run?.taskId ?? null) : command.task;
  b.emit({ _tag: "LeaseBound", lease: command.lease, ...(taskId === null ? {} : { taskId }) });
  if (taskId === null) return;
  const { alias, acquiredAt } = command.lease;
  b.effect(
    "lease.task",
    `${b.state.conversationId}/lease/${alias}`,
    b.state.headSeq,
    run?.id ?? null,
    {
      leaseId: acquiredAt === undefined ? null : `${alias}/${acquiredAt}`,
      taskId,
    } satisfies LeaseTaskPayload,
  );
};

/** The task and the identity of the holding zcp should tell it to. */
export interface LeaseTaskPayload {
  readonly leaseId: string | null;
  readonly taskId: string;
}

const decodeLeaseTaskRefusal = Schema.decodeUnknownOption(
  Schema.Struct({
    result: Schema.Struct({ outcome: Schema.Literal("refused"), code: LeaseTaskRefusal }),
  }),
);

/** A refusal is filed on the run that acquired the lease and never ends that run. */
export const leaseTaskSettled = (b: StepBuilder, runId: RunId | null, outcome: EffectOutcome) => {
  if (outcome.kind !== "ok") return;
  const answer = Option.getOrUndefined(decodeLeaseTaskRefusal(outcome.value));
  if (answer === undefined) return;
  recordChangeRefusal(
    b,
    runId,
    answer.result.code === "task_differs"
      ? "This lease already belongs to another task."
      : "zcp could not find the lease for this task.",
  );
};

/**
 * Archiving is the person's word that the conversation's work is done: the branch of the lease it
 * works on goes back to its pool. zcp releases it only with nothing unsaved there (it never
 * forces), so a refusal keeps the binding and nothing is lost. A lease of no branch is kept: zcp
 * releases a branch, never one container.
 */
export const askLeaseRelease = (b: StepBuilder): void => {
  const lease = workingLease(b.state);
  if (lease === null || lease.branch === null) return;
  // One release at a time: archived again before it started, the one asked still runs.
  if (Object.values(b.state.effects).some((effect) => effect.kind === "lease.release")) return;
  b.effect(
    "lease.release",
    `${b.state.conversationId}/lease/${lease.alias}`,
    b.state.headSeq,
    null,
    {
      alias: lease.alias,
      branch: lease.branch,
      ...(lease.repo === undefined ? {} : { repo: lease.repo }),
    } satisfies LeaseReleasePayload,
  );
};

/** What a `lease.release` effect asks: the bound lease, and the branch (and repository) zcp releases. */
export interface LeaseReleasePayload {
  readonly alias: string;
  readonly branch: string;
  readonly repo?: string;
}

const decodeLeaseReleaseValue = Schema.decodeUnknownOption(
  Schema.Struct({ alias: LeaseAlias, branch: TrimmedNonEmptyString, result: LeaseReleaseResult }),
);

/**
 * The release's receipt; a release that went unbinds the conversation from the lease it named. An
 * outcome the handler never gave (the worker gave up on it) is a release not made, of the lease the
 * conversation works on; with none bound, the outcome alone records it.
 */
export const leaseReleaseSettled = (b: StepBuilder, outcome: EffectOutcome): void => {
  const value = outcome.kind === "ok" ? decodeLeaseReleaseValue(outcome.value) : Option.none();
  if (Option.isSome(value)) {
    const { alias, branch, result } = value.value;
    b.emit({ _tag: "LeaseReleaseSettled", alias, branch, result });
    // A release made only in part unbinds the conversation only when its own lease went.
    const went =
      result.outcome === "released" ||
      (result.outcome === "failed" &&
        result.released?.some((lease) => lease.lease === alias) === true);
    if (went && b.state.leases.some(({ lease }) => lease.alias === alias)) {
      b.emit({ _tag: "LeaseUnbound", alias });
    }
    return;
  }
  const lease = workingLease(b.state);
  if (lease === null || lease.branch === null) return;
  const reason =
    outcome.kind === "failed" || outcome.kind === "cut"
      ? outcome.reason
      : outcome.kind === "timed-out"
        ? `zcp did not answer the release within ${Math.round(outcome.after / 1000)} s`
        : "the release's answer could not be read";
  b.emit({
    _tag: "LeaseReleaseSettled",
    alias: lease.alias,
    branch: lease.branch,
    result: { outcome: "failed", reason },
  });
};
