/**
 * An effect's outcome: what each settled effect does to the run and the session.
 *
 * @module engine/domain/decide.effects
 */
import type {
  EffectId,
  EffectOutcome,
  ItemId,
  ProviderOptionSelection,
  RuntimeMode,
  SessionCapabilities,
  SessionId,
  TurnHandle,
} from "@t3tools/contracts";

import { activeRun, type ConversationState, type RunRecord } from "./state.ts";
import { ENGINE, Rejected, type StepBuilder, isLive } from "./decide.step.ts";
import {
  armIdle,
  closeSession,
  mayKeepBusySession,
  PREPARED_IDLE_MS,
  sessionClosed,
} from "./decide.sessions.ts";
import { asleep, asleepEnd } from "./decide.asleep.ts";
import { reopenCarried } from "./decide.carried.ts";
import { openSteer, reportsPickup, runOfSteer, waitsInTurn } from "./decide.queue.ts";
import { admittedInTurn } from "./decide.ownTurns.ts";
import { settleDriverAnswer } from "./decide.questions.ts";
import {
  admitNext,
  dispatch,
  updatePerson,
  wordsGo,
  endRun,
  markStarted,
  recordLoose,
  redispatch,
  sendAgain,
} from "./decide.runs.ts";
import { leaseReleaseSettled, leaseTaskSettled } from "./decide.lease.ts";
import { originToldSettled, valueDeclinedSettled } from "./decide.asks.ts";

/** What a `session.open` effect settles with. */
export interface SessionOpenedValue {
  readonly sessionId: SessionId;
  readonly driver: string;
  readonly model: string | null;
  readonly nativeRef: string | null;
  readonly capabilities: SessionCapabilities;
  /** The model the open asked for (its payload's), when the handler says. */
  readonly requestedModel?: string | null;
  /** The instance the open asked for. */
  readonly instanceId?: string | null;
  /** The model options the open asked for. */
  readonly options?: ReadonlyArray<ProviderOptionSelection> | null;
  /** The runtime mode the session opened with. */
  readonly runtimeMode?: RuntimeMode;
  /** Whose login its agent was started on. */
  readonly login?: string;
  /** The rotation the open served, null for none; absent from a build that did not say. */
  readonly rotation?: { readonly fresh: boolean; readonly seed: string | null } | null;
  /** The thread generation the open was asked for. */
  readonly generation?: number;
  /** The brief it read from the record, when the open was asked for one. */
  readonly brief?: string;
  /**
   * The rotation's seed, for an agent that hears it before its next message: told as a brief
   * is, and already in the record since the rotation.
   */
  readonly seed?: string;
}

/** What a `run.prepare` effect read for the run. */
export interface RunPreparedValue {
  readonly where?: string;
  /** Whose login the run was admitted on. */
  readonly login?: string;
  readonly refused?: ReadonlyArray<string>;
}

/** The driver would not stop this work alone: it is offered alone no more, only with the rest. */
const onlyStopsWhole = (b: StepBuilder, id: EffectId): void => {
  const item = b.state.items[id.slice(0, id.indexOf("/e/provider.stopWork/"))];
  if (item?.body.kind !== "work" || item.body.stoppable !== true) return;
  const { stoppable: _alone, ...body } = item.body;
  b.emit({ _tag: "ItemUpdated", runId: item.runId, itemId: item.id, body });
};

const steeredItem = (id: EffectId) => id.slice(0, id.indexOf("/e/provider.steer/"));

/** How a message whose steer failed reads: refused, unless the driver knows it may have arrived. */
const notTaken = (outcome: EffectOutcome): "refused" | "unknown" => {
  const undelivered = outcome.kind === "failed" ? outcome.undelivered : undefined;
  return undelivered === undefined || undelivered === true ? "refused" : "unknown";
};

/** A steered message that did not reach the agent says so, and why. */
const steerFailed = (b: StepBuilder, id: string, outcome: EffectOutcome, why: string): void => {
  const item = b.state.items[id];
  if (item?.body.kind !== "person" || item.runId === null) return;
  // Its line says why it did not reach the agent, never that the agent reads it.
  const body = { ...item.body, delivery: { state: notTaken(outcome), at: b.now, why } };
  b.emit({ _tag: "ItemUpdated", runId: item.runId, itemId: item.id, body });
};

/**
 * A steer that settles once its turn has ended. Failed, its message says so and closes. Taken, it
 * closes as sent, unless the driver is still to report whether the agent read it.
 */
const lateSteer = (
  b: StepBuilder,
  id: EffectId,
  outcome: EffectOutcome,
  failure: string | null,
): void => {
  const item = b.state.items[steeredItem(id)];
  if (item === undefined) {
    const own = runOfSteer(b.state, steeredItem(id) as ItemId);
    if (failure !== null && own !== undefined) updatePerson(b, own, notTaken(outcome), failure);
    return;
  }
  if (!openSteer(item)) return;
  if (failure !== null) steerFailed(b, item.id, outcome, failure);
  else if (reportsPickup(b.state)) return;
  const { body } = b.state.items[item.id] ?? item;
  b.emit({ _tag: "ItemClosed", runId: item.runId, itemId: item.id, body });
};

/** Only admission refuses a run, and before anything of it ran: its words are the refusal. */
const endRefused = (
  b: StepBuilder,
  run: RunRecord,
  { reason, admission, forNow }: Extract<EffectOutcome, { readonly kind: "failed" }>,
): void => {
  endRun(
    b,
    run,
    {
      kind: "failed",
      reason,
      next: null,
      ...(admission === undefined ? {} : { admission }),
      ...(forNow === true ? { forNow: true } : {}),
    },
    "inferred-from-effect",
    undefined,
    { detail: "refused", refusal: reason },
  );
  admitNext(b);
};

export const effectSettled = (b: StepBuilder, id: EffectId, outcome: EffectOutcome): void => {
  const effect = b.state.effects[id];
  if (effect === undefined) throw new Rejected("unknown-effect");
  const answered = effect.kind === "provider.steer" ? b.state.answering[id] : undefined;
  const closing = b.state.closing?.effectId === id ? b.state.closing : null;
  b.emit({ _tag: "EffectOutcomeRecorded", effectId: id, kind: effect.kind, outcome });
  if (effect.kind === "provider.respond") return settleDriverAnswer(b, id, outcome);
  if (effect.kind === "lease.release") {
    if (effect.leaseRelease !== undefined) leaseReleaseSettled(b, effect.leaseRelease, outcome);
    return;
  }
  if (effect.kind === "lease.task") return leaseTaskSettled(b, effect.runId, outcome);
  // The receipt is its outcome, recorded above. Nothing in the conversation waits on it.
  if (effect.kind === "task.started") return;
  // zcp's answer is in: the agent hears the person's answer only now.
  if (effect.kind === "origin.answered") return originToldSettled(b, effect.wakes, outcome);
  if (effect.kind === "value.declined") return valueDeclinedSettled(b, effect.wakes, outcome);
  const failure =
    outcome.kind === "ok"
      ? null
      : outcome.kind === "unknown"
        ? `an outcome this build does not know (${outcome.type})`
        : outcome.kind === "timed-out"
          ? `The agent did not answer within ${Math.round(outcome.after / 1000)} s.`
          : outcome.reason;
  // A call that timed out says nothing of what the agent did: only evidence ends a run.
  const timedOut = outcome.kind === "timed-out";
  if (effect.kind === "provider.stopWork") {
    // Asked, the work ends on the driver's own word; one it would not stop runs on.
    if (failure !== null && !timedOut) onlyStopsWhole(b, id);
    return;
  }
  if (effect.kind === "session.close") return sessionCloseSettled(b, closing, outcome);
  if (answered !== undefined) {
    // The answer steered into the turn that waits on it: taken is its evidence. One the agent
    // never said it took, refused or unanswered in time, is the person's to give again.
    if (failure === null) {
      b.emit({
        _tag: "RequestClosed",
        runId: answered.runId,
        requestId: answered.id,
        state: "answered",
      });
    } else reopenCarried(b, answered, `The answer did not reach the agent: ${failure}`);
  }
  const run = effect.runId === null ? undefined : b.state.runs[effect.runId];
  if (run === undefined || run.state === "ended") {
    if (effect.kind === "session.open" && outcome.kind === "ok") openSession(b, outcome.value);
    // Opened while the person wrote, or for a message they took back: one sent meanwhile goes on it
    // (or opens its own, where this one failed); with none, it waits for one only shortly.
    if (effect.kind === "session.open") {
      if (b.state.activeRunId !== null) return redispatch(b);
      armIdle(b, PREPARED_IDLE_MS);
    }
    if (effect.kind === "provider.steer" && run !== undefined) lateSteer(b, id, outcome, failure);
    // A send its session's exit outran: the end left the message unknown while the send was in
    // flight; its outcome proving it never reached the agent settles it refused.
    if (
      run !== undefined &&
      effect.kind === "provider.send" &&
      outcome.kind === "failed" &&
      (outcome.undelivered === undefined || outcome.undelivered === true) &&
      run.trigger.kind === "person" &&
      run.personBody?.delivery.state === "unknown"
    ) {
      const goes = run.end === null ? undefined : wordsGo(b.state, run, run.end, b.now);
      updatePerson(b, run, "refused", undefined, goes);
    }
    admitNext(b);
    return;
  }
  switch (effect.kind) {
    case "run.prepare": {
      if (waitsInTurn(run)) {
        const refused = outcome.kind === "failed" && outcome.refused === true;
        return admittedInTurn(b, b.run(run.id), refused ? outcome.reason : null);
      }
      if (outcome.kind === "failed" && outcome.refused === true) {
        if (run.state !== "admitted") return;
        // A refusal for an instance the agent no longer is ends nothing: the current one is asked.
        if (run.preparedFor !== (b.state.agent?.instanceId ?? null)) {
          return dispatch(b, b.run(run.id));
        }
        const from = run.personBody?.from;
        // HQ's notice refused for now is told again once it may run: as one taken back, it draws nothing.
        if (
          outcome.forNow === true &&
          outcome.admission === undefined &&
          from?.kind === "mate" &&
          from.message.kind === "notice"
        ) {
          endRun(b, run, { kind: "stopped", by: ENGINE }, "inferred-from-effect");
          return admitNext(b);
        }
        return endRefused(b, run, outcome);
      }
      if (run.state === "admitted") dispatch(b, b.run(run.id));
      return;
    }
    case "session.open":
      // A run requeued meanwhile keeps the session for when it is admitted again.
      if (run.state === "queued") {
        if (outcome.kind === "ok") openSession(b, outcome.value);
        return;
      }
      // Its login became another person's between its admission and the agent's start.
      if (outcome.kind === "failed" && outcome.refused === true) {
        // As at admission: a refusal for an instance the agent no longer is ends nothing.
        if (run.preparedFor !== (b.state.agent?.instanceId ?? null)) return dispatch(b, run);
        return endRefused(b, run, outcome);
      }
      if (failure !== null) {
        // The agent may no longer hold the thread it resumed: the run's end says so.
        const resumed = outcome.kind === "failed" && outcome.resumed === true;
        const facts = resumed ? { detail: "resume-failed" as const } : {};
        const end = { kind: "failed", reason: failure, next: null } as const;
        endRun(b, run, end, "inferred-from-effect", undefined, facts);
        admitNext(b);
        return;
      }
      openSession(b, outcome.kind === "ok" ? outcome.value : undefined);
      // The replaced session may have held a message sent before this run's: that one goes first.
      if (b.run(run.id).state === "queued") return admitNext(b);
      if (run.state === "admitted") dispatch(b, b.run(run.id));
      return;
    case "provider.send": {
      // Its session exited while the message was on its way (`session-exited` left the run to this).
      const died = run.state === "sending" && b.state.session?.id !== run.sessionId;
      if (failure !== null) {
        const undelivered = outcome.kind === "failed" ? outcome.undelivered : undefined;
        if (undelivered === true && sendsAgain(b, run, failure)) return;
        if (undelivered !== true && run.stopAsked !== null && b.state.session?.id === run.sessionId)
          return closeSession(b, "stop");
        const refused = undelivered === undefined || undelivered === true;
        endRun(
          b,
          run,
          died && !refused
            ? { kind: "crashed", reason: failure }
            : { kind: "failed", reason: failure, next: null },
          died && !refused ? "inferred-from-crash" : "inferred-from-effect",
          refused ? "refused" : "unknown",
        );
        admitNext(b);
        return;
      }
      if (run.state === "sending") {
        const accepted = sendAccepted(outcome.kind === "ok" ? outcome.value : undefined);
        markStarted(b, run, accepted.providerTurnId, accepted.turn ?? run.turn);
      }
      if (died) {
        const end = { kind: "crashed", reason: "The agent's process exited." } as const;
        endRun(b, b.run(run.id), end, "inferred-from-crash");
        admitNext(b);
      }
      return;
    }
    case "provider.steer": {
      // A steer that never reached the agent (refused, or no live session) reads so.
      if (failure === null) return;
      const itemId = steeredItem(id);
      // A waiting message steered into the agent's own turn is its run's own message.
      if (run.trigger.kind === "person" && run.trigger.itemId === itemId) {
        updatePerson(b, run, notTaken(outcome), failure);
        return;
      }
      steerFailed(b, itemId, outcome, failure);
      return;
    }
    case "provider.interrupt":
      // The interrupt's acknowledgement is not the turn's end: the run stays until its own turn
      // ends. An interrupt that failed reached nobody, and the turn may still work: the Stop closes
      // its session, whose close ends the run.
      // A turn asleep on a dismissed question the engine could not end this way goes with its session.
      if (failure !== null && asleep(b.state, run)) return closeSession(b, "closed");
      if (failure !== null && run.stopAsked !== null && isLive(run)) {
        if (b.state.session?.id === run.sessionId) return closeSession(b, "stop");
        endRun(b, run, { kind: "stopped", by: run.stopAsked.by }, "stop-asked");
        admitNext(b);
      }
      return;
    default:
      return;
  }
};

/**
 * A message the session could not take never reached the agent (its session died under it): the
 * session is gone, and the run goes back to the head of the queue to be sent once more on a new
 * one (or ends stopped, when a Stop is asked). False when it already went twice: then it ends.
 */
export const sendsAgain = (b: StepBuilder, run: RunRecord, reason: string): boolean => {
  if (run.state !== "sending") return false;
  // The person's Stop comes before the cap: a message they stopped ends stopped, never failed.
  if (run.sendAttempts >= 2 && run.stopAsked === null) return false;
  if (b.state.session !== null && b.state.session.id === run.sessionId) {
    sessionClosed(b, b.state.session.id, run.stopAsked === null ? "exited" : "stop");
  }
  sendAgain(b, b.run(run.id), { reason: `undelivered: ${reason}` });
  admitNext(b);
  return true;
};

/**
 * The session closed as asked (or its close failed: it is treated as gone). A run still live on
 * it ends from that evidence; a session the idle check found busy is kept and idles again.
 */
const sessionCloseSettled = (
  b: StepBuilder,
  closing: ConversationState["closing"],
  outcome: EffectOutcome,
): void => {
  if (closing === null) return;
  const kept =
    mayKeepBusySession(closing.reason) &&
    outcome.kind === "ok" &&
    typeof outcome.value === "object" &&
    outcome.value !== null &&
    (outcome.value as { kept?: unknown }).kept === true;
  const run = activeRun(b.state);
  if (kept) {
    // A message that came meanwhile goes into it now; with none, it idles again.
    if (run?.state === "admitted") return dispatch(b, run, true);
    return armIdle(b);
  }
  if (run !== undefined && isLive(run) && run.sessionId === closing.sessionId) {
    endRun(
      b,
      run,
      run.stopAsked !== null
        ? { kind: "stopped", by: run.stopAsked.by }
        : asleep(b.state, run)
          ? asleepEnd(run)
          : { kind: "crashed", reason: `The session closed (${closing.reason}).` },
      "inferred-from-close",
    );
  }
  if (b.state.session?.id === closing.sessionId) {
    sessionClosed(b, closing.sessionId, closing.reason);
  }
  const admitted = activeRun(b.state);
  if (admitted?.state === "admitted") return dispatch(b, admitted);
  admitNext(b);
};

/** What a send settles with: the turn the message went into, and the driver's id for it. */
const sendAccepted = (
  value: unknown,
): { readonly turn: TurnHandle | null; readonly providerTurnId: string | null } => {
  const record =
    typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  return {
    turn: typeof record.turn === "string" ? (record.turn as TurnHandle) : null,
    providerTurnId: typeof record.providerTurnId === "string" ? record.providerTurnId : null,
  };
};

/** Whether the open served this rotation: one asked while the session opened is still owed. */
const servedRotation = (
  state: ConversationState,
  rotation: NonNullable<ConversationState["rotation"]>,
  opened: SessionOpenedValue,
): boolean => {
  if (opened.generation === undefined) return true;
  return (
    opened.generation === state.threadGeneration &&
    opened.rotation?.fresh === rotation.fresh &&
    opened.rotation.seed === rotation.seed
  );
};

const openSession = (b: StepBuilder, value: unknown): void => {
  const opened = value as SessionOpenedValue | undefined;
  if (opened === undefined || typeof opened.sessionId !== "string") return;
  const previous = b.state.session;
  const asked = b.state.rotation ?? null;
  const owed = asked !== null && !servedRotation(b.state, asked, opened) ? asked : null;
  if (previous !== null && previous.id !== opened.sessionId) {
    sessionClosed(b, previous.id, "model");
  }
  // What goes before the next message: the record's brief, then the rotation's seed.
  const told = [opened.brief, opened.seed]
    .filter((text) => text !== undefined && text !== "")
    .join("\n\n");
  b.emit({
    _tag: "SessionOpened",
    sessionId: opened.sessionId,
    driver: opened.driver,
    // What the open asked for, never what the conversation says now: a switch meanwhile rotates.
    requestedModel: opened.requestedModel !== undefined ? opened.requestedModel : b.state.model,
    ...(opened.instanceId === undefined ? {} : { instanceId: opened.instanceId }),
    ...(opened.options == null ? {} : { options: [...opened.options] }),
    ...(opened.runtimeMode === undefined ? {} : { runtimeMode: opened.runtimeMode }),
    ...(opened.login === undefined ? {} : { login: opened.login }),
    model: opened.model,
    nativeRef: opened.nativeRef,
    capabilities: opened.capabilities,
    rotatedFrom:
      previous !== null && previous.id !== opened.sessionId ? previous.id : b.state.rotatingFrom,
    ...(opened.brief === undefined && opened.seed === undefined ? {} : { brief: told }),
  });
  if (owed !== null) b.emit({ _tag: "SessionRotated", ...owed });
  // What the new agent is told of the conversation so far is in the record (rule 9).
  if (opened.brief !== undefined && opened.brief !== "") {
    recordLoose(b, { kind: "context", notes: [opened.brief] });
  }
};
