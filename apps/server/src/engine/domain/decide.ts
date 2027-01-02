/**
 * `decide(state, envelope, now)`: every rule and guard of a conversation, pure.
 *
 * A run moves only along its table (`runTable.ts`), one active at a time.
 * Admission asks the run's principal first (`run.prepare`), for the agent instance the run goes on
 * (an admission for another instance is asked again), then opens a session as an effect
 * when none fits (never as a side effect of a send), and waits while a usage limit pauses the
 * conversation. Every turn-scoped signal is routed to its own turn's run, never to the active one.
 * A run ends by evidence, its source the bridge's word (the agent, a Stop asked or confirmed, a
 * crash, a close, the next turn) or the engine's (a restart, an effect that failed for good); a
 * Stop ends a run only on its turn's own end. A restart cuts the active run and arms a
 * continuation only when no newer person message, no Stop, no archive and no maintenance turn
 * stands against it; the continuation is a new run that `joins` the cut one, as a usage resume
 * joins its limited run and an agent-started turn joins the run whose work it reports. Background
 * work a lost session took with it wakes the Mate once with a note naming it, unless a message
 * waiting to go carries the note. A watchdog only marks a running run unresponsive.
 *
 * @module engine/domain/decide
 */
import {
  type CommandId,
  type MateSettledNoticeItem,
  mateMessageNoticeHeading,
} from "@t3tools/contracts";

import type { Command, Decision, Envelope } from "./command.ts";
import { type ConversationState, crewCarriesOn, noticeOf } from "./state.ts";
import { Rejected, StepBuilder } from "./decide.step.ts";
import { endAsleep } from "./decide.asleep.ts";
import { workLives } from "./decide.lostWork.ts";
import { closeSession, replaceTools } from "./decide.sessions.ts";
import { admitNext, prepareSession, recordLoose, runAtWork } from "./decide.runs.ts";
import { rotateSession, switchModel, setRuntimeMode, chooseAgent } from "./decide.settings.ts";
import { requeue, steer, takeBack } from "./decide.steer.ts";
import { armWake, unarchived, wakeFired } from "./decide.wakes.ts";
import { limitGone, tryPastLimit } from "./decide.usage.ts";
import { agentDrew } from "./decide.drew.ts";
import {
  releaseTaskTake,
  send,
  startBriefAgain,
  stop,
  stopOneWork,
  withdraw,
} from "./decide.send.ts";
import { answer, dismiss, expireLostAnswers } from "./decide.questions.ts";
import {
  boardPutTold,
  closeUnnamedStart,
  githubSendsTold,
  originTold,
  valueHeldTold,
  vaultRestartedTold,
} from "./decide.asks.ts";
import { askLeaseRelease, bindLease, callNamesDraft, reuseLease } from "./decide.lease.ts";
import { effectSettled } from "./decide.effects.ts";
import { signals } from "./decide.signals.ts";
import { recovered } from "./decide.restart.ts";

export const decide = (state: ConversationState, envelope: Envelope, now: number): Decision => {
  const b = new StepBuilder(state, envelope, now);
  try {
    handle(b, envelope.command);
    expireLostAnswers(b, state);
    endAsleep(b, state);
  } catch (error) {
    if (error instanceof Rejected) {
      return {
        _tag: "Reject",
        rejection:
          error.detail === undefined
            ? { reason: error.reason }
            : { reason: error.reason, detail: error.detail },
      };
    }
    throw error;
  }
  return {
    _tag: "Accept",
    step: {
      events: b.events,
      effects: b.effects,
      details: b.details,
      ...(b.data.length === 0 ? {} : { data: b.data }),
      result: { _tag: "Accepted", seq: b.state.headSeq, ...b.result },
    },
  };
};

const settledNoticeBody = (
  b: StepBuilder,
  item: MateSettledNoticeItem,
  sendId: CommandId = b.envelope.commandId,
) =>
  ({
    kind: "person",
    text: mateMessageNoticeHeading(item.about, undefined, item.settled),
    attachments: [],
    sendId,
    from: { kind: "mate", message: item },
    delivery: { state: "delivered", at: b.now },
  }) as const;

/** Settles in place the item of the notice that opened `run`; refused for a run of anything else. */
const settleRunNotice = (
  b: StepBuilder,
  run: StepBuilder["state"]["runs"][string],
  item: MateSettledNoticeItem,
) => {
  if (
    run.trigger.kind !== "person" ||
    run.personBody?.from.kind !== "mate" ||
    run.personBody.from.message.id !== item.id
  )
    throw new Rejected("unknown-run");
  b.emit({
    _tag: "ItemUpdated",
    runId: run.id,
    itemId: run.trigger.itemId,
    body: settledNoticeBody(b, item, run.personBody.sendId),
  });
};

const handle = (b: StepBuilder, command: Command): void => {
  switch (command._tag) {
    case "Send":
      send(b, command);
      return;
    case "StartBriefAgain":
      return startBriefAgain(b, command);
    case "ReleaseTaskTake":
      return releaseTaskTake(b, command);
    case "Stop": {
      if (command.settledNotice !== undefined) {
        const run = b.state.runs[command.runId];
        // HQ's read can finish after the queue moved. Only the actor can apply this Stop safely.
        if (run?.state !== "queued") throw new Rejected("run-not-running");
        settleRunNotice(b, run, command.settledNotice);
      }
      return stop(
        b,
        command.runId,
        command.settledNotice === undefined ? command.expectTurnId : undefined,
        command.settledNotice === undefined ? command.waiting : undefined,
      );
    }
    case "StopWork":
      return stopOneWork(b, command.itemId);
    case "Withdraw":
      return withdraw(b, command.runId);
    case "Requeue":
      return requeue(b, command);
    case "TakeBack":
      return takeBack(b, command);
    case "Continue":
      if (command.on !== undefined) chooseAgent(b, { _tag: "ChooseAgent", ...command.on });
      return tryPastLimit(b, "the person asked to continue");
    case "AgentDrew":
      return agentDrew(b, command);
    case "ProviderUsage":
      if (limitGone(b.state, command.usage)) {
        // An agent keeps the account it started with: the next one starts with the new account.
        closeSession(b, "usage-limit");
        tryPastLimit(b, "the provider no longer reports the limit");
      }
      return;
    case "Answer":
      return answer(b, command);
    case "Dismiss":
      return dismiss(b, command.requestId);
    case "Steer":
      return steer(b, command);
    case "SwitchModel":
      return switchModel(b, command.model, command.options);
    case "SetRuntimeMode":
      return setRuntimeMode(b, command.runtimeMode);
    case "ChooseAgent":
      return chooseAgent(b, command);
    case "AssignAgent":
      if (b.state.archived) throw new Rejected("archived");
      if (JSON.stringify(b.state.agent) !== JSON.stringify(command.agent)) {
        b.emit({ _tag: "AgentAssigned", agent: command.agent, by: b.envelope.principal });
      }
      return;
    case "PrepareSession":
      return prepareSession(b);
    case "CloseSession":
      return closeSession(b, command.reason);
    case "ReplaceTools":
      return replaceTools(b);
    case "RotateSession":
      return rotateSession(b, command);
    case "MarkSeam":
      return recordLoose(b, {
        kind: "marker",
        marker: {
          kind: "crew.seam",
          ...(command.words === null ? {} : { reason: command.words }),
          seam: command.seam,
        },
      });
    case "CloseUnnamedStart":
      return closeUnnamedStart(b, command.requestId);
    case "Archive":
      if (b.state.archived) return;
      // Work at hand ends by a Stop first: an archive never leaves a run working out of sight.
      if (runAtWork(b.state)) throw new Rejected("working");
      // So does background work, for a person; a crewmate goes with what it left, whoever removed it.
      if (
        b.envelope.principal.kind === "person" &&
        !crewCarriesOn(b.state) &&
        b.state.session !== null &&
        workLives(b.state)
      )
        throw new Rejected("working");
      b.emit({ _tag: "ConversationArchived", by: b.envelope.principal });
      return askLeaseRelease(b);
    case "Unarchive":
      if (!b.state.archived) return;
      b.emit({ _tag: "ConversationUnarchived", by: b.envelope.principal });
      return unarchived(b);
    case "HoldForCrew": {
      const by = command.held ? "crew" : null;
      if (b.state.heldBy === by) return;
      b.emit({ _tag: "QueueHeld", by });
      return admitNext(b);
    }
    case "OriginTold":
      return originTold(b, command);
    case "GithubSendsTold":
      return githubSendsTold(b, command);
    case "BoardPutTold":
      return boardPutTold(b, command);
    case "VaultRestartedTold":
      return vaultRestartedTold(b, command);
    case "ValueHeldTold":
      return valueHeldTold(b, command);
    case "ForgetMateAnswer":
      if (
        b.state.awaits.some((awaited) => awaited.id === command.messageId) ||
        !b.state.answered.includes(command.messageId)
      )
        b.emit({ _tag: "MateAnswerHeard", messageId: command.messageId });
      return;
    case "RecordSettledNotice":
      if (b.state.archived) throw new Rejected("archived");
      const told = noticeOf(b.state, command.item.id)?.run;
      if (told?.state === "ended") return settleRunNotice(b, told, command.item);
      return recordLoose(b, settledNoticeBody(b, command.item), {
        kind: "person",
        principal: b.envelope.principal,
      });
    case "MarkMateAnswer":
      return recordLoose(b, {
        kind: "marker",
        marker: {
          kind: "mate.answer",
          answer: {
            messageId: command.messageId,
            item: command.itemId,
            to: command.to,
            ...(command.followUp === true ? { followUp: true as const } : {}),
          },
        },
      });
    case "BindLease":
      return bindLease(b, command);
    case "LeaseReused":
      return reuseLease(b, command);
    case "CallNamedDraft":
      return callNamesDraft(b, command);
    case "UnbindLease":
      if (b.state.leases.some(({ lease }) => lease.alias === command.ended)) {
        b.emit({ _tag: "LeaseUnbound", alias: command.ended });
      }
      return;
    case "ArmWake":
      return armWake(b, command);
    case "CancelWake":
      if (
        b.state.wakes[command.wakeId] === undefined ||
        b.state.wakes[command.wakeId]?.kind === "stop-deadline"
      )
        throw new Rejected("wake-not-armed");
      b.emit({ _tag: "WakeCancelled", wakeId: command.wakeId, reason: "cancelled" });
      return admitNext(b);
    case "WakeFired":
      return wakeFired(b, command.wakeId, command.armedSeq);
    case "EffectSettled":
      return effectSettled(b, command.effectId, command.outcome);
    case "ProviderSignals":
      return signals(b, command.sessionId, command.signals);
    case "Recovered":
      return recovered(
        b,
        command.cutEffects,
        command.unstartedEffects ?? [],
        command.words,
        command.restart,
        command.lastWords,
      );
  }
};
