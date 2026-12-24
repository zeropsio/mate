import { subscribeUpdateChanges, mergeUpdateSubscriptions } from "../update/subscribeChanges.ts";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";
import { ConversationId } from "@t3tools/contracts";
import { errorTag } from "@t3tools/shared/observability";

import { ProviderService } from "../provider/Services/ProviderService.ts";
import {
  forcedUpdateFacts,
  nativeResumeBlocker,
  type ResumeBinding,
} from "../update/NativeResume.ts";
import type {
  EngineIdleFacts,
  MateUpdateDrain,
  UpdateIdleFacts,
} from "../update/MateUpdateDrain.ts";
import { Conversations } from "./Conversations.ts";
import { EngineSignals } from "./EngineSignals.ts";
import { EffectOutbox } from "./outbox/EffectOutbox.ts";
import { providerThreadOf, TurnPump } from "./pump/TurnPump.ts";
import { isEngineStoreError } from "./store/EngineStore.ts";
import {
  engineStateBlockers,
  lastRunEndedAt,
  leftToRestart,
  restartClosesSession,
} from "./updateIdle.ts";

export const makeEngineUpdateDrain = Effect.gen(function* () {
  const conversations = yield* Conversations;
  const pump = yield* TurnPump;
  const provider = yield* ProviderService;
  const signals = yield* EngineSignals;
  const outbox = yield* EffectOutbox;
  const sql = yield* SqlClient.SqlClient;
  const admission = conversations.updateAdmission;
  const hold = conversations.updateHold;
  if (admission === undefined || hold === undefined) return undefined;

  const facts = Effect.gen(function* () {
    const leftToRestartThreads = new Set<string>();
    const blockers: string[] = [
      ...(yield* pump.updateBlockers ?? Effect.succeed(["provider pump state unknown"])),
    ];
    const position = yield* pump.updatePosition ?? Effect.succeed(undefined);
    let sessions: Awaited<Effect.Success<ReturnType<typeof provider.listSessions>>> | undefined;
    const rows = yield* sql<{
      readonly conversation_id: string;
    }>`SELECT conversation_id FROM engine_conversation WHERE owner_kind = 'conversation'`;
    for (const row of rows) {
      const state = yield* conversations.state(ConversationId.make(row.conversation_id));
      blockers.push(
        ...engineStateBlockers(state).map((reason) => `${row.conversation_id}: ${reason}`),
      );
      const thread = providerThreadOf(state.conversationId, state.threadGeneration);
      const left = leftToRestart(state);
      if (left) leftToRestartThreads.add(thread);
      sessions ??= yield* provider.listSessions();
      const live = sessions.find((session) => session.threadId === thread);
      if (!restartClosesSession(state, thread, live !== undefined && live.status !== "closed"))
        continue;
      const driver = state.session?.driver ?? state.agent?.driver;
      const [binding] = yield* sql<ResumeBinding>`
        SELECT provider_name, provider_instance_id, resume_cursor_json FROM provider_session_runtime WHERE thread_id = ${thread}
      `;
      // A turn left to the restart keeps its session open, so its live cursor runs ahead of the
      // binding. The restart's stop writes it there (ProviderService's stopAll finalizer); the
      // stored binding is what the next session resumes from without it, so it alone must hold.
      const reason = yield* nativeResumeBlocker({
        driver,
        ...(live === undefined || left ? {} : { liveCursor: live.resumeCursor }),
        instanceId: state.session?.instanceId ?? state.agent?.instanceId,
        binding,
      });
      if (reason !== undefined) blockers.push(`${row.conversation_id}: ${reason}`);
    }
    // A row the update holds back is not in flight: it starts after the restart, and so does
    // every row queued behind it in its lane.
    if (yield* outbox.inFlight(yield* hold.parked)) blockers.push("unsettled worker receipt");
    blockers.push(
      ...(yield* pump.updateBlockers ?? Effect.succeed(["provider pump state unknown"])),
    );
    const finalPosition = yield* pump.updatePosition ?? Effect.succeed(undefined);
    if (position === undefined || finalPosition !== position)
      blockers.push("provider state changed during idle proof");
    return {
      idle: blockers.length === 0,
      blockers,
      leftToRestart: leftToRestartThreads,
    } satisfies EngineIdleFacts;
  }).pipe(
    Effect.catchCause((cause) => {
      const error = Cause.squash(cause);
      const tag = isEngineStoreError(error)
        ? `${error._tag} during ${error.operation} (${errorTag(error.cause)})`
        : errorTag(error);
      const blocker = `engine state unreadable: ${tag}`;
      return Effect.logWarning("engine update drain: state unreadable", { blocker }).pipe(
        Effect.as<EngineIdleFacts>({
          idle: false,
          blockers: [blocker],
          leftToRestart: new Set(),
        }),
      );
    }),
  );

  const quiesce = (input: { readonly force: boolean }) =>
    Effect.gen(function* () {
      const proof = input.force ? Effect.map(facts, forcedUpdateFacts) : facts;
      if (!(yield* admission.closed)) return { idle: false, blockers: ["admission is open"] };
      const before = yield* proof;
      if (!before.idle) return before;
      return yield* Effect.gen(function* () {
        for (const host of yield* pump.updateHosts ?? Effect.succeed([])) {
          if ((yield* host.current) === null) continue;
          // Left by the proof that admitted the close, whatever the run does since: an answer given
          // meanwhile goes into the live turn, and the proof below calls the update off.
          if (before.leftToRestart.has(host.thread)) continue;
          // The proved-idle close must finish rather than being cut by the updater's deadline.
          yield* host.record({ kind: "stop", cause: "idle" });
          yield* provider.stopSession({ threadId: host.thread });
          yield* host.record({ kind: "stopped" });
          yield* host.settled;
        }
        return yield* proof;
      }).pipe(Effect.uninterruptible);
    }).pipe(
      Effect.catchCause(() =>
        Effect.succeed<UpdateIdleFacts>({
          idle: false,
          blockers: ["native sessions could not quiesce"],
        }),
      ),
    );

  const lastTurnEndedAt = Effect.gen(function* () {
    let latest: number | undefined;
    const rows = yield* sql<{
      readonly conversation_id: string;
    }>`SELECT conversation_id FROM engine_conversation WHERE owner_kind = 'conversation'`;
    for (const row of rows) {
      const ended = lastRunEndedAt(
        yield* conversations.state(ConversationId.make(row.conversation_id)),
      );
      if (ended !== undefined && (latest === undefined || ended > latest)) latest = ended;
    }
    return latest;
  }).pipe(
    // Unreadable, it is as if a turn just ended: the wait only grows.
    Effect.catchCause(() => Effect.map(Clock.currentTimeMillis, (now): number | undefined => now)),
  );

  return {
    // What it no longer holds may start: the worker looks again.
    hold: (what) =>
      Effect.flatMap(hold.hold(what), (moved) => (moved ? signals.effects.ring : Effect.void)),
    release: Effect.flatMap(hold.release, (moved) => (moved ? signals.effects.ring : Effect.void)),
    held: { effects: hold.parked, changes: Stream.fromPubSub(hold.changed) },
    begin: admission.begin,
    lastTurnEndedAt,
    cancel: admission.cancel.pipe(Effect.andThen(signals.wakes.ring)),
    facts,
    quiesce,
    seal: admission.seal,
    unseal: admission.unseal,
    subscribeChanges: mergeUpdateSubscriptions([
      admission.subscribeChanges,
      subscribeUpdateChanges(hold.changed),
      subscribeUpdateChanges(signals.commits),
      ...(pump.subscribeUpdateChanges === undefined ? [] : [pump.subscribeUpdateChanges]),
    ]),
    changes: Stream.mergeAll(
      [
        admission.changes,
        Stream.fromPubSub(hold.changed),
        Stream.fromPubSub(signals.commits).pipe(Stream.map(() => void 0)),
        pump.updateChanges ?? Stream.empty,
      ],
      { concurrency: "unbounded" },
    ),
  } satisfies MateUpdateDrain;
});
