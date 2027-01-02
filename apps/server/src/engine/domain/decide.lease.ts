/**
 * A conversation binds each pool lease its agent acquires, with the task of the run that acquired
 * it, and tells zcp that task. An archive asks to release every holding still bound.
 *
 * @module engine/domain/decide.lease
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  type EffectOutcome,
  LeaseReleaseResult,
  type LeaseReleaseTarget,
  LeaseTaskRefusal,
  type RunId,
  sameRunDraft,
} from "@t3tools/contracts";

import type { Command, HeldTask } from "./command.ts";
import { settleStarts } from "./decide.asks.ts";
import { isLive, type StepBuilder } from "./decide.step.ts";
import { taskActedFor } from "./decide.taskChange.ts";
import {
  activeRun,
  leaseHoldingId,
  runAbout,
  type ConversationState,
  type RunRecord,
} from "./state.ts";

/**
 * A named acquire can finish after another run has started; one from a turn filed beside a run's
 * own is that run's. A turn is the run's that took it last (a message that went into a filed turn
 * takes it from the run it was filed under; a message that joined a running turn, from its run).
 */
const acquiringRun = (state: ConversationState, providerTurnId: string | undefined) => {
  if (providerTurnId !== undefined) {
    return Object.values(state.runs).findLast(
      (run) =>
        run.providerTurnId === providerTurnId ||
        (run.filed?.some((f) => f.providerTurnId === providerTurnId) ?? false),
    );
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
  if (run === undefined) return false;
  const acting = taskActedFor(b.state, run);
  if (acting === null) return false;
  const other = heldTasks?.find(({ taskId }) => taskId !== acting);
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
 * The run whose call took a Draft's copy or handed the Draft over works on it: said once per run. A
 * crewmate's work is its crew's, which names its own Draft.
 */
export const callNamesDraft = (
  b: StepBuilder,
  command: Extract<Command, { readonly _tag: "CallNamedDraft" }>,
): void => {
  if (b.state.agent?.profile.kind === "crewmate") return;
  const run = acquiringRun(b.state, command.providerTurnId);
  if (run === undefined || runAbout(run).some((draft) => sameRunDraft(draft, command.draft)))
    return;
  b.emit({ _tag: "RunNamedDraft", runId: run.id, draft: command.draft });
};

/**
 * A lease binds the conversation with its task: the one it carries over from its group's lease
 * that ended (`task`), else the task the run that acquired it acts for (`taskActedFor`). A lease already
 * bound under its alias binds nothing again.
 */
export const bindLease = (
  b: StepBuilder,
  command: Extract<Command, { readonly _tag: "BindLease" }>,
): void => {
  // An archived conversation binds a late acquisition and asks for its release. Replacements for
  // ended holdings require an unarchived conversation.
  if (b.state.archived && command.task !== undefined) return;
  if (b.state.leases.some(({ lease }) => lease.alias === command.lease.alias)) return;
  const run =
    command.task === undefined ? acquiringRun(b.state, command.providerTurnId) : undefined;
  if (refuseOtherTask(b, run, command.heldTasks)) return;
  // The conversation's own acquire started its work: an ask where to start it waits on nothing
  // (Pipa acquired from main on the Chief's word while its card stayed open, 2026-12-20). An
  // acquire refused as another task's starts none.
  if (command.task === undefined) settleStarts(b, { acquired: command.lease.branch });
  const taskId = command.task === undefined ? taskActedFor(b.state, run) : command.task;
  b.emit({ _tag: "LeaseBound", lease: command.lease, ...(taskId === null ? {} : { taskId }) });
  if (taskId !== null) {
    const { alias } = command.lease;
    b.effect(
      "lease.task",
      `${b.state.conversationId}/lease/${alias}`,
      b.state.headSeq,
      run?.id ?? null,
      {
        leaseId: leaseHoldingId(command.lease),
        taskId,
      } satisfies LeaseTaskPayload,
    );
  }
  if (b.state.archived) askLeaseRelease(b, command.lease);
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

/** Only an archive asks for every holding. A later event concerns one exact holding. */
export const askLeaseRelease = (b: StepBuilder, only?: LeaseReleaseTarget): void => {
  const pending = Object.values(b.state.effects);
  for (const { lease } of b.state.leases) {
    if (only !== undefined && !sameHolding(only, lease)) continue;
    if (pending.some(({ leaseRelease }) => leaseRelease && sameHolding(leaseRelease, lease))) {
      continue;
    }
    const { alias, acquiredAt, branch } = lease;
    const target: LeaseReleaseTarget = {
      alias,
      branch,
      ...(acquiredAt === undefined ? {} : { acquiredAt }),
    };
    b.effect(
      "lease.release",
      `${b.state.conversationId}/lease/${alias}`,
      b.state.headSeq,
      null,
      target,
      {
        leaseRelease: target,
      },
    );
  }
};

export const sameHolding = (a: LeaseReleaseTarget, b: LeaseReleaseTarget): boolean =>
  a.alias === b.alias && a.acquiredAt === b.acquiredAt;

const decodeLeaseReleaseResult = Schema.decodeUnknownOption(LeaseReleaseResult);

/** A settlement reports the holding the request addressed even if the alias now holds another. */
export const leaseReleaseSettled = (
  b: StepBuilder,
  target: LeaseReleaseTarget,
  outcome: EffectOutcome,
): void => {
  const value = outcome.kind === "ok" ? decodeLeaseReleaseResult(outcome.value) : Option.none();
  const result = Option.getOrElse(value, (): LeaseReleaseResult => ({
    outcome: "failed",
    reason:
      outcome.kind === "failed" || outcome.kind === "cut"
        ? outcome.reason
        : outcome.kind === "timed-out"
          ? `zcp did not answer the release within ${Math.round(outcome.after / 1000)} s`
          : "the release's answer could not be read",
  }));
  b.emit({ _tag: "LeaseReleaseSettled", ...target, result });
  if (
    result.outcome === "released" &&
    b.state.leases.some(({ lease }) => sameHolding(target, lease))
  ) {
    b.emit({ _tag: "LeaseUnbound", alias: target.alias });
  }
  // A second archive skips a request whose withdrawal the engine has yet to record.
  if (result.outcome === "withdrawn" && b.state.archived) askLeaseRelease(b, target);
};
