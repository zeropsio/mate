/**
 * The engine conversation's one write boundary: send, stop, answer, dismiss, steer and the
 * conversation's settings (model and options, runtime mode, agent), each recorded before it leaves
 * under the engine command id it carries. The engine's receipt is the answer; a call that never
 * left stays unsent (Send again re-sends under the same id); a lost answer is asked of the engine
 * by that id — its stored receipt settles it, its absence lets the same id go once more (the
 * engine applies a command once), and an engine that cannot be asked leaves the operation
 * unresolved with the next action named. A call waits for its answer as long as its socket holds:
 * no clock interrupts it, since the Mate's step commits once it is queued, and a call cut short
 * would tell neither side the truth. The conversation says when the Mate is slow to confirm a
 * message. No clock decides that it was taken or refused.
 *
 * @module data/operations/executors/mateEngine
 */
import {
  EngineWireError,
  EnvironmentAuthorizationError,
  MATE_ENGINE_PROTOCOLS,
  PersonLocale,
  WS_METHODS,
  type CommandResult,
  type EngineAnswer,
  type EngineCallResult,
  type EngineContinueInput,
  type EngineSendInput,
  type EngineSettleResult,
  type EngineReceiptResult,
  type EnvironmentId,
  type ChatFileAttachment,
  type ChatImageAttachment,
  type MessageAbout,
  type RunId,
  type ProviderInteractionMode,
  type ProviderOptionSelection,
  type RuntimeMode,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SubscriptionRef from "effect/SubscriptionRef";

import {
  EnvironmentNotRegisteredError,
  type EnvironmentRegistry,
} from "../../../connection/registry.ts";
import { EnvironmentSupervisor } from "../../../connection/supervisor.ts";
import {
  EnvironmentRpcUnavailableError,
  request,
  type EnvironmentRpcFailure,
} from "../../../rpc/client.ts";
import { neverLeft } from "../../../rpc/link.ts";
import type { OperationIntent } from "../../model.ts";
import { readsOfState, type AccountStore } from "../../store.ts";
import {
  mateEngineStop,
  stopObservable,
  type EngineAcceptance,
  type EngineOperationTarget,
} from "../mateEngine.ts";
import { engineAgainId, engineResendId, engineSteerMissed } from "@t3tools/shared/engineItems";
import { failureWords } from "@t3tools/shared/failureWords";

const isPersonLocale = Schema.is(PersonLocale);

export class EngineOperationFailed extends Schema.TaggedError<EngineOperationFailed>()(
  "EngineOperationFailed",
  {
    /** `refused`: the engine (or the Mate's protocol) said no; `unsent`: it never arrived; `unresolved`: unknown. */
    outcome: Schema.Literals(["refused", "unsent", "unresolved"]),
    message: Schema.String,
    code: Schema.optionalKey(Schema.String),
  },
) {}

/** How an engine call can fail: the socket, the Mate's registration, or the engine's own error. */
export type EngineCallError =
  | EnvironmentRpcFailure<typeof WS_METHODS.engineSend>
  | EnvironmentRpcUnavailableError
  | EnvironmentNotRegisteredError;

/** The engine's calls as this boundary makes them; the wire adds the protocol it speaks. */
export interface EngineCallWire {
  readonly call: (
    environmentId: string,
    command:
      | {
          readonly kind: "send";
          readonly conversationId: string;
          readonly commandId: string;
          readonly text: string;
          /** What the agent hears with `text` that the person did not type: never a value. */
          readonly context?: ReadonlyArray<string>;
          readonly attachments: ReadonlyArray<ChatImageAttachment | ChatFileAttachment>;
          readonly interactionMode?: ProviderInteractionMode;
          /** A press on a page sent it for the person: never the conversation's subject. */
          readonly fromPanel?: true;
          /** Sent to be put on the Board: its bubble says so. */
          readonly forBoard?: true;
          /** Sent for the person on a voice call: its bubble says so. */
          readonly fromCall?: true;
          /** The Draft the person aimed it at: its turn names it from its start. */
          readonly about?: MessageAbout;
          /** The run that broke off which the press goes on with (`EngineSendInput.continues`). */
          readonly continues?: RunId;
          /** The person's settings, set in the message's own step (`EngineSendInput.settings`). */
          readonly settings?: NonNullable<EngineSendInput["settings"]>;
          /** Whether it may go into the work now running (`EngineSendInput.into`). */
          readonly into?: NonNullable<EngineSendInput["into"]>;
        }
      | {
          readonly kind: "stop";
          readonly conversationId: string;
          readonly commandId: string;
          readonly runId: string | null;
          /** Takes back the person's message still waiting in `runId`: never a Stop of work. */
          readonly withdraw?: true;
          /** With `withdraw`: the message steered into the stopped `runId`, unread (`TakeBack`). */
          readonly itemId?: string;
          /** The turn the person saw: the engine refuses the Stop once a later turn runs. */
          readonly expectTurnId?: string;
          /** The runs of the person's words the control drew waiting: taken back with the Stop. */
          readonly waiting?: ReadonlyArray<string>;
          /** The one piece of work to stop, by its item: its run goes on. */
          readonly work?: string;
        }
      | {
          readonly kind: "continue";
          readonly conversationId: string;
          readonly commandId: string;
          readonly on?: NonNullable<EngineContinueInput["on"]>;
        }
      | {
          readonly kind: "answer";
          readonly conversationId: string;
          readonly commandId: string;
          readonly requestId: string;
          readonly answer: EngineAnswer;
          readonly summary: string;
          readonly fromCall?: true;
        }
      | {
          readonly kind: "dismiss";
          readonly conversationId: string;
          readonly commandId: string;
          readonly requestId: string;
        }
      | {
          readonly kind: "steer";
          readonly conversationId: string;
          readonly commandId: string;
          readonly runId: string;
          readonly text: string;
          readonly context?: ReadonlyArray<string>;
          readonly attachments?: ReadonlyArray<ChatImageAttachment | ChatFileAttachment>;
          readonly about?: MessageAbout;
          /** A press on a page sent it: never the person's own words. */
          readonly fromPanel?: true;
          /** Sent to be put on the Board (`/board`): the item keeps that mark. */
          readonly forBoard?: true;
          /** Sent for the person on a voice call: its bubble says so. */
          readonly fromCall?: true;
          /** As a send's: set in the steer's own step. */
          readonly settings?: NonNullable<EngineSendInput["settings"]>;
        }
      | {
          readonly kind: "switch-model";
          readonly conversationId: string;
          readonly commandId: string;
          readonly model: string;
          readonly options?: ReadonlyArray<ProviderOptionSelection>;
        }
      | {
          readonly kind: "set-archived";
          readonly conversationId: string;
          readonly commandId: string;
          readonly archived: boolean;
        }
      | {
          readonly kind: "set-runtime-mode";
          readonly conversationId: string;
          readonly commandId: string;
          readonly runtimeMode: RuntimeMode;
        }
      | {
          readonly kind: "assign-agent";
          readonly conversationId: string;
          readonly commandId: string;
          readonly instanceId: string;
          readonly model: string;
          readonly options?: ReadonlyArray<ProviderOptionSelection>;
        },
  ) => Effect.Effect<EngineCallResult, EngineCallError>;
  readonly receipt: (
    environmentId: string,
    conversationId: string,
    commandId: string,
  ) => Effect.Effect<EngineReceiptResult, EngineCallError>;
  /**
   * What the Mate answered a message, once and for good: an id that never reached it is closed.
   * Null from a Mate that cannot say it (`PreparedConnection.settle`).
   */
  readonly settle: (
    environmentId: string,
    conversationId: string,
    commandId: string,
    messageKey?: string,
  ) => Effect.Effect<EngineSettleResult | null, EngineCallError>;
}

/**
 * What became of a message sent before: `never-arrived` and closed for good by asking, or its id
 * went with `other-words` than those now asked about (`EngineSettleInput.messageKey`).
 */
export type SentMessageEnd = "taken" | "refused" | "never-arrived" | "other-words";

type EngineSettled = Extract<EngineSettleResult, { readonly _tag: "Settled" }>;

const settledEnd = (settled: EngineSettled): SentMessageEnd => {
  if (settled.became === "done") return "taken";
  if (settled.became === "never_arrived") return "never-arrived";
  return settled.result.rejection.reason === "other-words" ? "other-words" : "refused";
};

export type EngineCommand = Parameters<EngineCallWire["call"]>[1];

const PROTOCOL = Math.max(...MATE_ENGINE_PROTOCOLS);

/**
 * The engine's calls over the Mate's own socket. A send carries the language of the person's app
 * (`locale`, read as it is sent); a tag the wire would refuse goes as none.
 */
export function makeEngineCallWire(
  registry: EnvironmentRegistry["Service"],
  locale: () => string | undefined,
): EngineCallWire {
  return {
    call: (environmentId, command) => {
      const id = environmentId as EnvironmentId;
      const base = {
        protocol: PROTOCOL,
        conversationId: command.conversationId as never,
        commandId: command.commandId as never,
      };
      switch (command.kind) {
        case "send": {
          const tag = locale();
          return registry.run(
            id,
            request(WS_METHODS.engineSend, {
              ...base,
              text: command.text,
              ...(command.context === undefined ? {} : { context: command.context }),
              ...(command.attachments.length === 0 ? {} : { attachments: command.attachments }),
              ...(command.interactionMode === undefined
                ? {}
                : { interactionMode: command.interactionMode }),
              ...(command.fromPanel === true ? { fromPanel: true as const } : {}),
              ...(command.forBoard === true ? { forBoard: true as const } : {}),
              ...(command.fromCall === true ? { fromCall: true as const } : {}),
              ...(command.about === undefined ? {} : { about: command.about }),
              ...(command.continues === undefined ? {} : { continues: command.continues }),
              ...(command.settings === undefined ? {} : { settings: command.settings }),
              ...(command.into === undefined ? {} : { into: command.into }),
              ...(tag !== undefined && isPersonLocale(tag) ? { locale: tag } : {}),
            }),
          );
        }
        case "stop":
          return registry.run(
            id,
            request(WS_METHODS.engineStop, {
              ...base,
              ...(command.runId === null ? {} : { runId: command.runId as never }),
              ...(command.withdraw === true ? { withdraw: true as const } : {}),
              ...(command.itemId === undefined ? {} : { itemId: command.itemId as never }),
              ...(command.expectTurnId === undefined
                ? {}
                : { expectTurnId: command.expectTurnId as never }),
              ...(command.waiting === undefined ? {} : { waiting: command.waiting as never }),
              ...(command.work === undefined ? {} : { work: command.work as never }),
            }),
          );
        case "continue":
          return registry.run(
            id,
            request(WS_METHODS.engineContinue, {
              ...base,
              ...(command.on === undefined ? {} : { on: command.on }),
            }),
          );
        case "answer":
          return registry.run(
            id,
            request(WS_METHODS.engineAnswer, {
              ...base,
              requestId: command.requestId as never,
              answer: command.answer,
              summary: command.summary,
              ...(command.fromCall === true ? { fromCall: true as const } : {}),
            }),
          );
        case "dismiss":
          return registry.run(
            id,
            request(WS_METHODS.engineDismiss, {
              ...base,
              requestId: command.requestId as never,
            }),
          );
        case "steer":
          return registry.run(
            id,
            request(WS_METHODS.engineSteer, {
              ...base,
              runId: command.runId as never,
              text: command.text,
              ...(command.context === undefined ? {} : { context: command.context }),
              ...(command.attachments === undefined ? {} : { attachments: command.attachments }),
              ...(command.about === undefined ? {} : { about: command.about }),
              ...(command.fromPanel === true ? { fromPanel: true as const } : {}),
              ...(command.forBoard === true ? { forBoard: true as const } : {}),
              ...(command.fromCall === true ? { fromCall: true as const } : {}),
              ...(command.settings === undefined ? {} : { settings: command.settings }),
            }),
          );
        case "switch-model":
          return registry.run(
            id,
            request(WS_METHODS.engineSwitchModel, {
              ...base,
              model: command.model,
              ...(command.options === undefined ? {} : { options: command.options }),
            }),
          );
        case "set-archived":
          return registry.run(
            id,
            request(WS_METHODS.engineSetArchived, {
              ...base,
              archived: command.archived,
            }),
          );
        case "set-runtime-mode":
          return registry.run(
            id,
            request(WS_METHODS.engineSetRuntimeMode, {
              ...base,
              runtimeMode: command.runtimeMode,
            }),
          );
        case "assign-agent":
          return registry.run(
            id,
            request(WS_METHODS.engineAssignAgent, {
              ...base,
              instanceId: command.instanceId,
              model: command.model,
              ...(command.options === undefined ? {} : { options: command.options }),
            }),
          );
      }
    },
    receipt: (environmentId, conversationId, commandId) =>
      registry.run(
        environmentId as EnvironmentId,
        request(WS_METHODS.engineReceipt, {
          protocol: PROTOCOL,
          conversationId: conversationId as never,
          commandId: commandId as never,
        }),
      ),
    settle: (environmentId, conversationId, commandId, messageKey) =>
      registry.run(
        environmentId as EnvironmentId,
        Effect.gen(function* () {
          const supervisor = yield* EnvironmentSupervisor;
          const peer = Option.getOrUndefined(yield* SubscriptionRef.get(supervisor.prepared));
          if (peer === undefined)
            return yield* new EnvironmentRpcUnavailableError({
              environmentId: environmentId as EnvironmentId,
              message: "This Mate is not connected yet.",
            });
          if (peer.settle !== true) return null;
          return yield* request(WS_METHODS.engineSettle, {
            protocol: PROTOCOL,
            conversationId: conversationId as never,
            commandId: commandId as never,
            ...(messageKey === undefined ? {} : { messageKey }),
          });
        }),
      ),
  };
}

const isWireError = Schema.is(EngineWireError);
const isUnauthorized = Schema.is(EnvironmentAuthorizationError);
const messageOf = (error: unknown) => failureWords(error, String(error));

/**
 * How long asking the engine for a lost answer's stored receipt may take: a read of its records,
 * which changes nothing, so cutting it short is safe. Past it the operation is unresolved.
 */
const ENGINE_RECEIPT_WITHIN = "15 seconds";

const NOT_KNOWN = "The Mate did not answer, so whether it took this is not known.";

/** A refusal's words for a person, by the engine's reason. */
const REFUSALS: Readonly<Record<string, string>> = {
  archived: "This conversation is archived.",
  "unknown-request": "That question is no longer open.",
  "not-answerable": "That question can no longer be answered.",
  "not-dismissible": "The agent waits on this question: it needs an answer, or stop the work.",
  "run-not-running": "Nothing is running to stop.",
  "run-ended": "That work has already ended.",
  "stop-already-asked": "Stop was already asked.",
  "steer-unsupported": "This agent cannot take a message while it works.",
  "run-continued": "That work was already picked up again.",
  "nothing-to-continue":
    "Nothing to pick up again: newer work came after it, or it didn't break off.",
  "background-work":
    "The agent is still running background work, and this change needs a new session that would end it.",
  working: "The agent is still working: stop it first.",
};

export function makeMateEngineOperations(options: {
  readonly store: AccountStore;
  readonly wire: EngineCallWire;
  readonly makeId: () => string;
}) {
  const { store, wire } = options;
  let closed = false;
  const stops = new Set<string>();
  /** A stop ends when its run's record ends: read whenever the store changes, never on a clock. */
  const settleStops = () => {
    if (closed || stops.size === 0) return;
    const read = readsOfState(store.state());
    for (const requestId of Array.from(stops)) {
      const record = store.state().operations.get(requestId);
      if (record?.intent.kind !== "mate-engine-stop" || record.receipt === null) continue;
      if (mateEngineStop.settledBy?.(read, record.intent, record.receipt) == null) {
        // Nothing here follows it any more (never opened, or forgotten): its end cannot be seen.
        if (!stopObservable(read, record.intent, record.receipt)) {
          stops.delete(requestId);
          store.dispatch({
            kind: "operation-exhausted",
            requestId,
            unobservable: {
              nextActor: "you",
              nextAction: "Open the conversation to see whether it stopped.",
              reason: "The Mate took the Stop; this view no longer follows that conversation.",
            },
          });
        }
        continue;
      }
      stops.delete(requestId);
      store.dispatch({
        kind: "operation-receipt",
        receipt: {
          ...record.receipt,
          outcome: { kind: "succeeded", evidence: "What it stopped has ended." },
        },
      });
    }
  };
  const unlisten = store.subscribe(settleStops);

  const closedFailure = () =>
    new EngineOperationFailed({ outcome: "unsent", message: "This account has closed." });

  const settle = (
    requestId: string,
    intent: OperationIntent & EngineOperationTarget,
    result: EngineCallResult,
  ): Effect.Effect<EngineAcceptance, EngineOperationFailed> => {
    if (result._tag === "Accepted") {
      const accepted: EngineAcceptance = {
        seq: result.seq,
        ...(result.runId === undefined ? {} : { runId: result.runId }),
        ...(result.itemId === undefined ? {} : { itemId: result.itemId }),
        ...(result.requestId === undefined ? {} : { requestId: result.requestId }),
      };
      const pending = intent.kind === "mate-engine-stop";
      store.dispatch({
        kind: "operation-receipt",
        receipt: {
          requestId,
          operationId: requestId,
          executor: "mate",
          affected: [],
          handles: [accepted.itemId ?? accepted.runId ?? requestId],
          acceptance: { kind: "accepted", result: accepted },
          outcome: pending
            ? { kind: "pending" }
            : { kind: "succeeded", evidence: "The Mate's engine accepted it." },
        },
      });
      if (pending) {
        stops.add(requestId);
        // The run may have ended before the answer came.
        settleStops();
      }
      return Effect.succeed(accepted);
    }
    const refusal =
      result._tag === "Rejected"
        ? {
            reason:
              result.rejection.detail ??
              REFUSALS[result.rejection.reason] ??
              "The Mate's engine refused it.",
            code: result.rejection.reason,
          }
        : {
            reason: result.unserved.message,
            code: result.unserved.reason === "protocol" ? "update" : "not-on-engine",
          };
    return refuse(requestId, refusal.reason, refusal.code);
  };

  /** A refusal is the operation's answer: nothing was applied, nothing is asked again. */
  const refuse = (requestId: string, reason: string, code: string) => {
    store.dispatch({
      kind: "operation-receipt",
      receipt: {
        requestId,
        operationId: requestId,
        executor: "mate",
        affected: [],
        handles: [],
        acceptance: { kind: "refused", reason, code },
        outcome: { kind: "pending" },
      },
    });
    return Effect.fail(new EngineOperationFailed({ outcome: "refused", message: reason, code }));
  };

  const attempt = (
    requestId: string,
    intent: OperationIntent & EngineOperationTarget,
    command: EngineCommand,
    mayRepeat: boolean,
  ): Effect.Effect<EngineAcceptance, EngineOperationFailed> =>
    Effect.gen(function* () {
      const answer = yield* Effect.exit(wire.call(intent.environmentId, command));
      if (closed) return yield* Effect.fail(closedFailure());
      if (Exit.isSuccess(answer)) return yield* settle(requestId, intent, answer.value);
      const error = Cause.findErrorOption(answer.cause);
      // The Mate refused the caller before the engine saw the call: a refusal, never a doubt.
      if (Option.isSome(error) && isUnauthorized(error.value))
        return yield* refuse(requestId, error.value.message, "authorization");
      if (Option.isSome(error) && (neverLeft(error.value) || isWireError(error.value))) {
        const message = messageOf(error.value);
        store.dispatch({ kind: "operation-unsent", requestId, reason: message });
        return yield* Effect.fail(new EngineOperationFailed({ outcome: "unsent", message }));
      }
      store.dispatch({
        kind: "operation-uncertain",
        requestId,
        reason: messageOf(Cause.squash(answer.cause)),
      });
      const looked = yield* Effect.exit(
        wire
          .receipt(intent.environmentId, intent.conversationId, requestId)
          .pipe(Effect.timeoutOption(ENGINE_RECEIPT_WITHIN)),
      );
      if (closed) return yield* Effect.fail(closedFailure());
      if (Exit.isSuccess(looked) && Option.isSome(looked.value)) {
        const receipt = looked.value.value;
        switch (receipt._tag) {
          case "Found":
            return yield* settle(requestId, intent, receipt.result as CommandResult);
          case "Unserved":
            return yield* settle(requestId, intent, receipt);
          case "None":
            store.dispatch({ kind: "operation-absent", requestId });
            if (mayRepeat) return yield* attempt(requestId, intent, command, false);
        }
      } else store.dispatch({ kind: "operation-lookup-failed", requestId });
      store.dispatch({
        kind: "operation-exhausted",
        requestId,
        unobservable: {
          nextActor: "you",
          nextAction: "Read the conversation before trying again.",
          reason: NOT_KNOWN,
        },
      });
      return yield* Effect.fail(
        new EngineOperationFailed({ outcome: "unresolved", message: NOT_KNOWN }),
      );
    });

  const execute = (
    intent: OperationIntent & EngineOperationTarget,
    command: (commandId: string) => EngineCommand,
    commandId?: string,
  ) =>
    Effect.suspend(() => {
      if (closed) return Effect.fail(closedFailure());
      const requestId = commandId ?? options.makeId();
      store.dispatch({ kind: "operation-recorded", requestId, intent });
      return attempt(requestId, intent, command(requestId), true).pipe(
        Effect.map((accepted) => ({ requestId, ...accepted })),
      );
    });

  /** A Mate's stored end of a message, asked with `settle`; null from one that cannot say it. */
  const settledAnswer = (target: EngineOperationTarget, commandId: string, messageKey?: string) =>
    wire.settle(target.environmentId, target.conversationId, commandId, messageKey).pipe(
      Effect.timeout(ENGINE_RECEIPT_WITHIN),
      Effect.mapError(messageOf),
      Effect.flatMap((answer) =>
        answer?._tag === "Unserved" ? Effect.fail(answer.unserved.message) : Effect.succeed(answer),
      ),
      Effect.mapError((message) => new EngineOperationFailed({ outcome: "unresolved", message })),
    );

  /**
   * As `settledAnswer`, from a Mate from before it: this withdraw of no run goes under the
   * message's own id, so one still on its way finds that id answered and is never taken.
   */
  const lastAnswer = (target: EngineOperationTarget, commandId: string) =>
    wire
      .call(target.environmentId, {
        kind: "stop",
        conversationId: target.conversationId,
        commandId,
        runId: commandId,
        withdraw: true,
      })
      .pipe(
        Effect.timeout(ENGINE_RECEIPT_WITHIN),
        Effect.mapError(messageOf),
        Effect.flatMap((answer) =>
          answer._tag === "Unserved"
            ? Effect.fail(answer.unserved.message)
            : Effect.succeed(answer),
        ),
        Effect.mapError((message) => new EngineOperationFailed({ outcome: "unresolved", message })),
      );

  /** What the Mate has answered under an id so far, null where that id never reached it. */
  const storedAnswer = (target: EngineOperationTarget, commandId: string) =>
    wire.receipt(target.environmentId, target.conversationId, commandId).pipe(
      Effect.timeout(ENGINE_RECEIPT_WITHIN),
      Effect.mapError(messageOf),
      Effect.flatMap((receipt) =>
        receipt._tag === "Unserved"
          ? Effect.fail(receipt.unserved.message)
          : Effect.succeed(receipt._tag === "None" ? null : receipt.result),
      ),
      Effect.mapError((message) => new EngineOperationFailed({ outcome: "unresolved", message })),
    );

  return {
    /**
     * What became of a message whose page went before its answer came; one not taken by now never is,
     * and one another tab sent again since is read from that send's receipt.
     */
    messageEnd: (
      target: EngineOperationTarget & {
        readonly messageId: string;
        /**
         * The words as they went (`messageKey`), one for each time their pictures were uploaded
         * anew; absent where they were saved before the key was.
         */
        readonly messageKeys?: ReadonlyArray<string> | undefined;
      },
    ): Effect.Effect<SentMessageEnd, EngineOperationFailed> =>
      Effect.gen(function* () {
        let end: SentMessageEnd = "refused";
        for (const id of [target.messageId, engineResendId(target.messageId)]) {
          let said = yield* settledAnswer(target, id, target.messageKeys?.[0]);
          for (const key of target.messageKeys?.slice(1) ?? [])
            if (said !== null && settledEnd(said) === "other-words")
              said = yield* settledAnswer(target, id, key);
          end =
            said !== null
              ? settledEnd(said)
              : (yield* lastAnswer(target, id))._tag === "Accepted"
                ? "taken"
                : "refused";
          if (end === "taken") return end;
          // Only a page from before `into` sent it on under a second id, once its steer was missed.
          const missed =
            said?.became === "refused" && engineSteerMissed(said.result.rejection.reason);
          if (said !== null && !missed) break;
        }
        for (let again = engineAgainId(target.messageId); ; again = engineAgainId(again)) {
          const sent = yield* storedAnswer(target, again);
          if (sent === null) return end;
          if (sent._tag === "Accepted") return "taken";
          if ((yield* storedAnswer(target, engineResendId(again)))?._tag === "Accepted")
            return "taken";
        }
      }),
    send: (
      target: EngineOperationTarget & {
        readonly text: string;
        /** What the agent hears with `text` that the person did not type; never retained here. */
        readonly context?: ReadonlyArray<string>;
        /** Pictures by reference, files by the id they were uploaded under. */
        readonly attachments?: ReadonlyArray<ChatImageAttachment | ChatFileAttachment>;
        /** `plan`: the agent plans the turn. Absent: default. */
        readonly interactionMode?: ProviderInteractionMode;
        /** The send's own id where its caller already gave it one (the message's id). */
        readonly commandId?: string;
        /** A press on a page sent it for the person: never the conversation's subject. */
        readonly fromPanel?: true;
        /** Sent to be put on the Board: its bubble says so. */
        readonly forBoard?: true;
        /** Sent for the person on a voice call: its bubble says so. */
        readonly fromCall?: true;
        /** The Draft the person aimed it at: its turn names it from its start. */
        readonly about?: MessageAbout;
        /** The run that broke off which the press goes on with: its run joins it. */
        readonly continues?: RunId;
        /** The person's agent, model and mode, set in the message's own step. */
        readonly settings?: NonNullable<EngineSendInput["settings"]>;
        /** Whether it may go into the work now running; only to a Mate that reads it. */
        readonly into?: NonNullable<EngineSendInput["into"]>;
      },
    ) =>
      execute(
        {
          kind: "mate-engine-send",
          environmentId: target.environmentId,
          conversationId: target.conversationId,
          text: target.text,
          pictures: target.attachments?.length ?? 0,
        },
        (commandId) => ({
          kind: "send",
          conversationId: target.conversationId,
          commandId,
          text: target.text,
          ...(target.context === undefined ? {} : { context: target.context }),
          attachments: target.attachments ?? [],
          ...(target.interactionMode === undefined
            ? {}
            : { interactionMode: target.interactionMode }),
          ...(target.fromPanel === true ? { fromPanel: true as const } : {}),
          ...(target.forBoard === true ? { forBoard: true as const } : {}),
          ...(target.fromCall === true ? { fromCall: true as const } : {}),
          ...(target.about === undefined ? {} : { about: target.about }),
          ...(target.continues === undefined ? {} : { continues: target.continues }),
          ...(target.settings === undefined ? {} : { settings: target.settings }),
          ...(target.into === undefined ? {} : { into: target.into }),
        }),
        target.commandId,
      ),
    stop: (
      target: EngineOperationTarget & {
        readonly runId?: string;
        readonly withdraw?: true;
        readonly itemId?: string;
        readonly expectTurnId?: string;
        readonly waiting?: ReadonlyArray<string>;
        readonly work?: string;
      },
    ) =>
      execute(
        {
          kind: "mate-engine-stop",
          environmentId: target.environmentId,
          conversationId: target.conversationId,
          runId: target.runId ?? null,
          ...(target.work === undefined ? {} : { work: target.work }),
        },
        (commandId) => ({
          kind: "stop",
          conversationId: target.conversationId,
          commandId,
          runId: target.runId ?? null,
          ...(target.withdraw === true ? { withdraw: true as const } : {}),
          ...(target.itemId === undefined ? {} : { itemId: target.itemId }),
          ...(target.expectTurnId === undefined ? {} : { expectTurnId: target.expectTurnId }),
          ...(target.waiting === undefined ? {} : { waiting: target.waiting }),
          ...(target.work === undefined ? {} : { work: target.work }),
        }),
      ),
    /** `on`: the work goes on on this agent and model, which the Mate picks in the same step. */
    continue: (
      target: EngineOperationTarget & { readonly on?: NonNullable<EngineContinueInput["on"]> },
    ) =>
      execute(
        {
          kind: "mate-engine-continue",
          environmentId: target.environmentId,
          conversationId: target.conversationId,
        },
        (commandId) => ({
          kind: "continue",
          conversationId: target.conversationId,
          commandId,
          ...(target.on === undefined ? {} : { on: target.on }),
        }),
      ),
    answer: (
      target: EngineOperationTarget & {
        readonly requestId: string;
        readonly answer: EngineAnswer;
        readonly summary: string;
        readonly fromCall?: true;
        /** The answer's own id where its press already made one. */
        readonly commandId?: string;
      },
    ) =>
      execute(
        {
          kind: "mate-engine-answer",
          environmentId: target.environmentId,
          conversationId: target.conversationId,
          requestId: target.requestId,
          summary: target.summary,
        },
        (commandId) => ({
          kind: "answer",
          conversationId: target.conversationId,
          commandId,
          requestId: target.requestId,
          answer: target.answer,
          summary: target.summary,
          ...(target.fromCall === true ? { fromCall: true as const } : {}),
        }),
        target.commandId,
      ),
    dismiss: (target: EngineOperationTarget & { readonly requestId: string }) =>
      execute(
        {
          kind: "mate-engine-dismiss",
          environmentId: target.environmentId,
          conversationId: target.conversationId,
          requestId: target.requestId,
        },
        (commandId) => ({
          kind: "dismiss",
          conversationId: target.conversationId,
          commandId,
          requestId: target.requestId,
        }),
      ),
    steer: (
      target: EngineOperationTarget & {
        readonly runId: string;
        readonly text: string;
        /** What the agent hears with `text` that the person did not type; never retained here. */
        readonly context?: ReadonlyArray<string>;
        /** Only where the session's steer carries them (`steerAttachments`). */
        readonly attachments?: ReadonlyArray<ChatImageAttachment | ChatFileAttachment>;
        /** The steer's own id where its caller already gave it one (the message's id). */
        readonly commandId?: string;
        /** What a page wrote it about: the run it steers into works on it until it ends. */
        readonly about?: MessageAbout;
        /** A press on a page sent it: never the person's own words. */
        readonly fromPanel?: true;
        /** Sent to be put on the Board (`/board`): the item keeps that mark. */
        readonly forBoard?: true;
        /** Sent for the person on a voice call: its bubble says so. */
        readonly fromCall?: true;
        /** As a send's: set in the steer's own step. */
        readonly settings?: NonNullable<EngineSendInput["settings"]>;
      },
    ) =>
      execute(
        {
          kind: "mate-engine-steer",
          environmentId: target.environmentId,
          conversationId: target.conversationId,
          runId: target.runId,
          text: target.text,
        },
        (commandId) => ({
          kind: "steer",
          conversationId: target.conversationId,
          commandId,
          runId: target.runId,
          text: target.text,
          ...(target.context === undefined ? {} : { context: target.context }),
          ...(target.attachments === undefined ? {} : { attachments: target.attachments }),
          ...(target.about === undefined ? {} : { about: target.about }),
          ...(target.fromPanel === undefined ? {} : { fromPanel: target.fromPanel }),
          ...(target.forBoard === undefined ? {} : { forBoard: target.forBoard }),
          ...(target.fromCall === undefined ? {} : { fromCall: target.fromCall }),
          ...(target.settings === undefined ? {} : { settings: target.settings }),
        }),
        target.commandId,
      ),
    /** The conversation's next model and its options, on the agent it already runs. */
    switchModel: (
      target: EngineOperationTarget & {
        readonly model: string;
        readonly options?: ReadonlyArray<ProviderOptionSelection>;
      },
    ) =>
      execute(
        {
          kind: "mate-engine-switch-model",
          environmentId: target.environmentId,
          conversationId: target.conversationId,
          model: target.model,
          ...(target.options === undefined ? {} : { options: target.options }),
        },
        (commandId) => ({
          kind: "switch-model",
          conversationId: target.conversationId,
          commandId,
          model: target.model,
          ...(target.options === undefined ? {} : { options: target.options }),
        }),
      ),
    /** Archive or restore the conversation through its existing receipt path. */
    setArchived: (target: EngineOperationTarget & { readonly archived: boolean }) =>
      execute(
        {
          kind: "mate-engine-set-archived",
          environmentId: target.environmentId,
          conversationId: target.conversationId,
          archived: target.archived,
        },
        (commandId) => ({
          kind: "set-archived",
          conversationId: target.conversationId,
          commandId,
          archived: target.archived,
        }),
      ),
    /** How freely the agent works, from its next run on. */
    setRuntimeMode: (target: EngineOperationTarget & { readonly runtimeMode: RuntimeMode }) =>
      execute(
        {
          kind: "mate-engine-set-runtime-mode",
          environmentId: target.environmentId,
          conversationId: target.conversationId,
          runtimeMode: target.runtimeMode,
        },
        (commandId) => ({
          kind: "set-runtime-mode",
          conversationId: target.conversationId,
          commandId,
          runtimeMode: target.runtimeMode,
        }),
      ),
    /** The conversation's agent: another provider instance, as the engine allows it. */
    assignAgent: (
      target: EngineOperationTarget & {
        readonly instanceId: string;
        readonly model: string;
        readonly options?: ReadonlyArray<ProviderOptionSelection>;
      },
    ) =>
      execute(
        {
          kind: "mate-engine-assign-agent",
          environmentId: target.environmentId,
          conversationId: target.conversationId,
          instanceId: target.instanceId,
        },
        (commandId) => ({
          kind: "assign-agent",
          conversationId: target.conversationId,
          commandId,
          instanceId: target.instanceId,
          model: target.model,
          ...(target.options === undefined ? {} : { options: target.options }),
        }),
      ),
    close: () => {
      closed = true;
      unlisten();
      stops.clear();
    },
  };
}

export type MateEngineOperations = ReturnType<typeof makeMateEngineOperations>;
