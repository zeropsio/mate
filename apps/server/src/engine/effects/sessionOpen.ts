/**
 * `session.open` (process-bound, lane `turn`): the conversation's session, opened as the engine
 * asked — never as a side effect of a send, a Stop or an answer.
 *
 * A session ProviderService still holds live on the conversation's thread is one the engine let go
 * of (its close failed or timed out): what it runs with is unknown, so it is stopped and never
 * adopted. The new one starts with the conversation's runtime mode (the workspace's until a person
 * set one), resuming from the thread's binding when there is one — a binding another instance of
 * the driver left too, which ProviderService resumes only when their resume state is compatible.
 * The session says which model options it takes per turn. The handler records its own settlement
 * before it opens the session's gate, since the actor refuses a session's boundaries until its
 * open has committed; the worker's settlement after it is the same receipt.
 *
 * A login can become another person's after its run was admitted. An agent reads its credential as
 * it starts, so whose the login is, is asked right before the start and again right after it: the
 * agent of a login that moved is stopped before any words reach it, and the run ends refused.
 *
 * @module engine/effects/sessionOpen
 */
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";
import {
  ItemId,
  SessionId,
  type ConversationId,
  type EffectOutcome,
  type Principal,
  type ProviderOptionSelection,
  type RunTrigger,
  type RuntimeMode,
  type SessionCapabilities,
} from "@t3tools/contracts";

import { ProviderService } from "../../provider/Services/ProviderService.ts";
import { DRIVER_CAPABILITIES } from "../bridge/capabilities.ts";
import type { BridgeDriver } from "../bridge/spi3.ts";
import { Conversations } from "../Conversations.ts";
import type { StopRecovery } from "../domain/state.ts";
import { readBrief } from "../read/brief.ts";
import type { SessionOpenedValue } from "../domain/decide.effects.ts";
import { effectSettledCommandId } from "../domain/ids.ts";
import type { EffectHandler } from "../outbox/EffectWorker.ts";
import { AgentWorkspace, ProviderUsageFeed, ThreadResume } from "../ports.ts";
import type { SessionHost } from "../pump/SessionHost.ts";
import { TurnPump } from "../pump/TurnPump.ts";
import { type AdmitRefusal, makeAdmit, makeKeeps } from "./admission.ts";
import { bounded, failed, knownDriver, recovering, timedOut, wordsOf } from "./shared.ts";

interface Payload {
  /** `null`: opened while a person writes, before any run; `principal` is that person. */
  readonly runId: string | null;
  /** Whom it opens for, and their run's trigger (absent from a run's open a build before it wrote). */
  readonly principal?: Principal;
  readonly trigger?: RunTrigger;
  readonly instanceId: string | null;
  readonly driver: string | null;
  readonly model: string | null;
  /** The agent's model options (absent from a payload a build before them wrote). */
  readonly options?: ReadonlyArray<ProviderOptionSelection> | null;
  readonly resume: string | null;
  readonly rotateFrom: string | null;
  /** The conversation's thread generation (absent from an open asked before it existed: 1). */
  readonly generation?: number;
  /** A rotation's open: a fresh thread (or a resumed one), told `seed` as it starts. */
  readonly fresh?: boolean;
  readonly seed?: string | null;
  /** The runtime mode a person set; absent: the workspace's. */
  readonly runtimeMode?: RuntimeMode;
  /** Another agent took the conversation over: brief it on the record. */
  readonly brief?: boolean;
  readonly recovery?: StopRecovery;
}

const ENGINE = { kind: "engine" } as const;

/** The end of an open whose login is no longer its person's: refused, as admission refuses. */
const refusedOpen = ({ words, admission }: AdmitRefusal) =>
  failed(words, { refused: true, ...(admission === undefined ? {} : { admission }) });

export const makeSessionOpen = Effect.gen(function* () {
  const provider = yield* ProviderService;
  const usage = yield* Effect.serviceOption(ProviderUsageFeed);
  const pump = yield* TurnPump;
  const conversations = yield* Conversations;
  const workspace = yield* AgentWorkspace;
  const sql = yield* SqlClient.SqlClient;
  const threadResume = yield* ThreadResume;
  const admit = yield* makeAdmit;
  const keeps = yield* makeKeeps;

  /** The model options a session of this driver takes on its next send, as V1 decides it. */
  const inSessionOptions = (driver: BridgeDriver, instanceId: string) =>
    DRIVER_CAPABILITIES[driver].modelOptions === "per-turn"
      ? Effect.succeed<NonNullable<SessionCapabilities["inSessionOptions"]>>("all")
      : provider.getCapabilities(instanceId as never).pipe(
          Effect.map((capabilities): NonNullable<SessionCapabilities["inSessionOptions"]> => [
            ...(capabilities.inSessionModelOptions ?? []),
          ]),
          // Unknown: every change waits for a new session, never applied to the wrong one.
          Effect.orElseSucceed(() => []),
        );

  /** `<thread>.<n>`: the conversation's n-th open, the same id for the same effect after a crash. */
  const sessionIdOf = (thread: string, conversation: ConversationId, effectId: string) =>
    sql<{ readonly n: number }>`
      SELECT count(*) AS n FROM engine_effect
      WHERE conversation_id = ${conversation} AND kind = 'session.open'
        AND rowid <= (SELECT rowid FROM engine_effect WHERE effect_id = ${effectId})
    `.pipe(Effect.map((rows) => SessionId.make(`${thread}.${rows[0]?.n ?? 1}`)));

  /** Stops the thread's agent; one that will not stop is said in the log. */
  const stop = (threadId: SessionHost["thread"], warning: string) =>
    bounded(provider.stopSession({ threadId })).pipe(
      Effect.catchCause((cause) =>
        Cause.hasInterrupts(cause)
          ? Effect.failCause(cause)
          : Effect.logWarning(warning, { cause }),
      ),
    );

  return {
    kind: "session.open",
    run: (row) =>
      Effect.gen(function* () {
        const payload = row.payload as Payload;
        if (payload.instanceId === null || payload.driver === null) {
          return failed("The conversation has no agent to open a session for.");
        }
        if (!knownDriver(payload.driver)) {
          return failed(`The engine cannot run the ${payload.driver} driver yet.`);
        }
        const whose = {
          instanceId: payload.instanceId,
          principal: payload.principal ?? ENGINE,
          trigger: payload.trigger ?? {
            kind: "person" as const,
            itemId: ItemId.make(row.effectId),
          },
        };
        const stillTheirs =
          payload.principal === undefined
            ? Effect.succeed({ refused: null, login: undefined })
            : keeps(whose);
        // No run was admitted for it: a person no run would go for starts no agent either.
        if (payload.runId === null) {
          const { refused } = yield* admit(whose);
          if (refused !== null) return failed(refused.words);
        }
        const driver = payload.driver;
        const host = yield* pump.hostFor(row.conversationId, driver, payload.generation ?? 1);
        const session = yield* sessionIdOf(host.thread, row.conversationId, row.effectId);
        const setup = yield* workspace.of(row.conversationId).pipe(
          Effect.catchTags({
            WorkspaceUnavailable: (unavailable) => Effect.succeed(unavailable),
          }),
        );
        // A workspace that cannot be told now (a crewmate's copy unread) opens nothing anywhere
        // else: the open is tried again, over minutes, as the copy's own effects are.
        if ("_tag" in setup)
          return { _tag: "Retry", reason: setup.message, patient: true } as const;
        // Read before the session starts: a read that fails leaves no session open behind it.
        const brief =
          payload.brief === true
            ? yield* readBrief(sql, row.conversationId, payload.recovery)
            : undefined;
        const left = (yield* provider.listSessions()).some(
          (candidate) =>
            String(candidate.threadId) === host.thread && candidate.status !== "closed",
        );
        if (left) {
          yield* stop(host.thread, "engine: a session left open would not stop; a new one starts");
          // What it still says is heard before the new session's words.
          yield* bounded(host.settled);
        }
        const before = yield* stillTheirs;
        if (before.refused !== null) return refusedOpen(before.refused);
        const runtimeMode = payload.runtimeMode ?? setup.runtimeMode;
        yield* host.begin(
          session,
          Option.isSome(usage) ? usage.value.credentialOf(payload.instanceId) : undefined,
        );
        yield* host.record({
          kind: "start",
          session,
          from:
            payload.fresh === true
              ? payload.seed == null
                ? "fresh"
                : "seeded"
              : payload.resume === null && payload.rotateFrom === null
                ? "fresh"
                : "resume",
        });
        const resume = yield* threadResume.of({
          thread: host.thread,
          instanceId: payload.instanceId,
        });
        const started = yield* Effect.exit(
          bounded(
            provider.startSession(host.thread, {
              threadId: host.thread,
              providerInstanceId: payload.instanceId as never,
              cwd: setup.cwd,
              runtimeMode,
              ...(resume.handedOver === undefined ? {} : { resumeCursor: resume.handedOver }),
              ...(payload.model === null
                ? {}
                : {
                    modelSelection: {
                      instanceId: payload.instanceId as never,
                      model: payload.model,
                      ...(payload.options == null ? {} : { options: payload.options }),
                    },
                  }),
            }),
          ),
        );
        if (started._tag === "Success" && started.value._tag === "None") {
          yield* host.record({
            kind: "start-failed",
            words: "The session did not open in time.",
          });
          yield* host.discard(session);
          return timedOut;
        }
        if (started._tag === "Failure") {
          if (Cause.hasInterrupts(started.cause)) return yield* Effect.failCause(started.cause);
          const words = wordsOf(started.cause);
          yield* host.record({ kind: "start-failed", words });
          yield* host.discard(session);
          // An agent that no longer holds the conversation it resumed (its own instance's or
          // one handed over) fails it as any other open.
          return failed(words, resume.resumes ? { resumed: true } : {});
        }
        const after = yield* stillTheirs;
        if (after.refused !== null) {
          yield* stop(host.thread, "engine: an agent on another person's login would not stop");
          yield* host.record({ kind: "start-failed", words: after.refused.words });
          yield* host.discard(session);
          return refusedOpen(after.refused);
        }
        // One that moved while the agent started, though it stayed runnable, is nobody's for certain.
        const login = before.login === after.login ? after.login : "none";
        const startedSession = Option.getOrThrow(started.value);
        yield* host.record({ kind: "started", resume: startedSession.resumeCursor });
        const value: SessionOpenedValue = {
          sessionId: session,
          driver,
          model: startedSession.model ?? payload.model,
          // The thread's binding holds the latest cursor; a later open of this thread resumes it.
          nativeRef: host.thread,
          capabilities: {
            steer: DRIVER_CAPABILITIES[driver].steer === "native",
            // A native steer is the provider's own send: it carries pictures and files as a send does.
            steerAttachments: DRIVER_CAPABILITIES[driver].steer === "native",
            selfTurns: DRIVER_CAPABILITIES[driver].selfTurns,
            steerTaken: DRIVER_CAPABILITIES[driver].steerTaken,
            stopClosesSession: DRIVER_CAPABILITIES[driver].interrupt.closesSession,
            stopsWork: DRIVER_CAPABILITIES[driver].stopsWork,
            inSessionOptions: yield* inSessionOptions(driver, payload.instanceId),
          },
          requestedModel: payload.model,
          instanceId: payload.instanceId,
          // None asked is none: an option set later is a change.
          options: payload.options ?? [],
          runtimeMode,
          ...(login === undefined ? {} : { login }),
          // A rotation asked while it opened is still owed: the step compares what this one served.
          rotation:
            payload.fresh === undefined
              ? null
              : { fresh: payload.fresh, seed: payload.seed ?? null },
          ...(payload.generation === undefined ? {} : { generation: payload.generation }),
          ...(brief === undefined ? {} : { brief }),
          // A fresh session's packet, on an agent whose session start does not tell it itself.
          ...(payload.fresh === true &&
          payload.seed != null &&
          DRIVER_CAPABILITIES[driver].startContext === "message"
            ? { seed: payload.seed }
            : {}),
        };
        const outcome: EffectOutcome = { kind: "ok", value };
        // Committed before the gate opens: the session's boundaries never meet an actor that has
        // not seen it open.
        yield* conversations.tell({
          commandId: effectSettledCommandId(row.effectId),
          conversationId: row.conversationId,
          principal: ENGINE,
          command: { _tag: "EffectSettled", effectId: row.effectId, outcome },
        });
        yield* host.openGate(session);
        return { _tag: "Done", outcome } as const;
      }).pipe(Effect.catchCause(recovering)),
  } satisfies EffectHandler;
});
