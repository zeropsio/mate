/**
 * SessionHost: one per conversation, the pump's side of its driver sessions.
 *
 * Its inbox takes the provider's events for the conversation's thread and the commands the
 * engine's handlers record, in the order they arrive; a handler records a send before it calls
 * the driver, so the bridge never mistakes the engine's turn for one the agent opened itself.
 * Each batch goes through the bridge's fold and `toCore`, then:
 *
 * 1. the boundaries go to the conversation's actor (one `ProviderSignals` per session and batch,
 *    its id derived from both, so a batch told twice converges); a session's boundaries are held
 *    until its open has committed, since the actor refuses a session it has not seen open;
 * 2. the evidence resolves the sends waiting on it — after the boundaries, so a turn's start or
 *    a session's exit is in the record before the send settles;
 * 3. streamed text goes to the live plane; an open item's words so far go into the record every
 *    `TEXT_KEPT_EVERY_MS` while it streams, so a kill loses no more than that.
 *
 * @module engine/pump/SessionHost
 */
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import type * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import {
  type ConversationId,
  type SpiEvent,
  type SpiToolCallImage,
  ThreadId,
  type TurnHandle,
  type TurnId,
} from "@t3tools/contracts";

import type { ProviderServiceShape } from "../../provider/Services/ProviderService.ts";
import type {
  BridgeDriver,
  EngineCommand,
  RequestKey,
  SendMode,
  SessionId,
  WorkKey,
} from "../bridge/spi3.ts";
import { callPrinted, callRecord } from "../../spi/callRecord.ts";
import { DRIVER_CAPABILITIES } from "../bridge/capabilities.ts";
import { type BridgeInput, makeTranslator, type NativeRequest } from "../bridge/translate.ts";
import type { ConversationsShape } from "../Conversations.ts";
import type { ProviderSignal } from "../domain/command.ts";
import { signalsCommandId } from "../domain/ids.ts";
import type { LiveBusShape } from "../LiveBus.ts";
import { publishedPage, type CallPictures } from "./callPictures.ts";
import { makeToCore, type SendEvidence, TEXT_KEPT_EVERY_MS } from "./toCore.ts";

export interface SessionHost {
  readonly conversationId: ConversationId;
  /** The ProviderService thread the conversation's sessions run on. */
  readonly thread: ThreadId;
  readonly driver: BridgeDriver;
  /** The engine session this host feeds, or none. */
  readonly current: Effect.Effect<SessionId | null>;
  /** A session the engine is opening: its boundaries are held until `openGate`. */
  readonly begin: (
    session: SessionId,
    readCredential?: Effect.Effect<string | null>,
  ) => Effect.Effect<void>;
  /** Records a command the engine sent, in order with the provider's events. */
  readonly record: (command: EngineCommand) => Effect.Effect<void>;
  /**
   * Records a send before its call and returns the wait for what became of it — taken, refused,
   * or its session closed first. The wait holds its own evidence: one that came before the
   * handler waits is never lost.
   */
  readonly beginSend: (
    turn: TurnHandle,
    mode: SendMode,
  ) => Effect.Effect<Effect.Effect<SendEvidence>>;
  /** The session's open has committed: its held boundaries go, and every later one. */
  readonly openGate: (session: SessionId) => Effect.Effect<void>;
  /** The session never opened: what it held is dropped. */
  readonly discard: (session: SessionId) => Effect.Effect<void>;
  /**
   * The words the session ended in when it ended unasked (Claude Code's own, for a start Claude
   * refused), once the events published so far are folded: a send that meets it gone says why.
   * None while it is live, after a close the engine asked for, or for an older session.
   */
  readonly exitWords: (session: SessionId) => Effect.Effect<string | undefined>;
  readonly nativeTurn: (turn: TurnHandle) => Effect.Effect<string | undefined>;
  /**
   * A Stop for a turn: records it and gives the turn's native id to interrupt now; a turn the
   * driver has not named yet (its send is still on the way) is interrupted the moment it opens.
   */
  readonly interruptOrDefer: (
    turn: TurnHandle,
    until?: number,
  ) => Effect.Effect<string | undefined>;
  readonly nativeRequest: (key: RequestKey) => Effect.Effect<NativeRequest | undefined>;
  /** The driver's task id of a piece of the current session's work that has not ended. */
  readonly nativeWork: (key: WorkKey) => Effect.Effect<string | undefined>;
  /** The item key the call of this native id made in the current session; none it does not know. */
  readonly itemOfNative: (nativeId: string) => Effect.Effect<string | undefined>;
  /** Background work alive in the current session (`WORK_ALIVE`). */
  readonly liveWork: Effect.Effect<number>;
  /** Helpers resting in the current session: they finished their turn and wait to be addressed. */
  readonly restingWork: Effect.Effect<number>;
  /**
   * The server is stopping under the current session: its open text items go to the record cut,
   * with the words they streamed, before the drivers go down and the restart cuts the run.
   */
  readonly keepWords: Effect.Effect<void>;
  readonly updateBlockers?: Effect.Effect<ReadonlyArray<string>>;
  /** Runs a driver call that outlives the handler that made it (a send that holds its turn). */
  readonly forkInSession: <A, E>(call: Effect.Effect<A, E>) => Effect.Effect<Fiber.Fiber<A, E>>;
  /** Nothing of it is live: no session, no send waiting, no Stop waiting on a turn. */
  readonly idle: Effect.Effect<boolean>;
  /** Lets it go: its fold and its fiber end (the pump evicts an idle host). */
  readonly close: Effect.Effect<void>;
  /** Takes one provider event (the pump's demux). */
  readonly offer: (event: SpiEvent) => Effect.Effect<void>;
  /** Returns once everything offered or recorded so far has been folded and told. */
  readonly settled: Effect.Effect<void>;
}

export interface SessionHostDeps {
  readonly conversations: ConversationsShape;
  readonly live: LiveBusShape;
  readonly provider: ProviderServiceShape;
  readonly scope: Scope.Scope;
  /** True once the server is shutting down: the drivers' ends then are the restart's to read. */
  readonly stopping: () => boolean;
  /** Returns once the events published so far have reached their hosts. */
  readonly quiet: Effect.Effect<void>;
  /** Where a call's pictures are stored before its record names them; none drops them. */
  readonly pictures?: CallPictures;
  /** Told after every change of the host's state, so its readers (and its idleness) look again. */
  readonly changed?: Effect.Effect<void>;
}

type Inbox =
  | { readonly _tag: "input"; readonly input: BridgeInput }
  | { readonly _tag: "mark"; readonly done: Deferred.Deferred<void> }
  /** Streamed words wait to go into the record (`TEXT_KEPT_EVERY_MS`). */
  | { readonly _tag: "keep" };

interface Gate {
  readonly readCredential?: Effect.Effect<string | null> | undefined;
  credentialFingerprint: string | null;
  state: "held" | "open" | "dropped";
  readonly held: Array<ReadonlyArray<ProviderSignal>>;
  batches: number;
  /** Its session closed while its open committed: `openGate` tells what it held, then forgets it. */
  closed: boolean;
}

const ENGINE = { kind: "engine" } as const;

/** A batch the actor did not take is told again after `min(30 s, 100 ms · 2^(n − 1))`. */
const batchRetryMs = (attempt: number): number =>
  Math.min(30_000, 100 * 2 ** Math.max(0, attempt - 1));

export const makeSessionHost = Effect.fnUntraced(function* (
  input: {
    readonly conversationId: ConversationId;
    readonly thread: ThreadId;
    readonly driver: BridgeDriver;
  },
  deps: SessionHostDeps,
) {
  const translator = makeTranslator({ driver: input.driver, threadId: input.thread });
  const toCore = makeToCore({ nativeTurn: translator.nativeTurn });
  const inbox = yield* Queue.unbounded<Inbox>();
  const lock = yield* Semaphore.make(1);
  const loginKept = DRIVER_CAPABILITIES[input.driver].keepsLogin;
  const gates = new Map<SessionId, Gate>();
  /** Sends waiting on their evidence, with the session they went into. */
  const waiting = new Map<
    TurnHandle,
    { readonly session: SessionId | null; readonly done: Deferred.Deferred<SendEvidence> }
  >();
  /** Stops asked before the driver named their turn: sent the moment it does. */
  const deferredInterrupts = new Map<TurnHandle, number | undefined>();
  let current: SessionId | null = null;
  /** The last session that ended unasked, with the words it ended in. */
  let exited: { readonly session: SessionId; readonly words: string } | null = null;
  let recording: SessionId | null = null;
  /** A keep of the streamed words is on its way. */
  let keeping = false;
  let sessionCalls = 0;
  const changed = deps.changed ?? Effect.void;
  const forkInSession = <A, E>(call: Effect.Effect<A, E>) =>
    Effect.gen(function* () {
      sessionCalls++;
      return yield* call.pipe(
        Effect.ensuring(
          Effect.sync(() => {
            sessionCalls--;
          }).pipe(Effect.andThen(changed)),
        ),
        Effect.forkIn(deps.scope),
      );
    });

  /**
   * Tells a batch until the actor takes it: a batch is content-idempotent, and one lost would
   * leave its run running forever (its turn's end). Backs off, never drops; stops only with the
   * server.
   */
  const tell = (session: SessionId, gate: Gate, signals: ReadonlyArray<ProviderSignal>) =>
    Effect.gen(function* () {
      if (deps.stopping()) return;
      gate.batches += 1;
      const envelope = {
        commandId: signalsCommandId(session, gate.batches),
        conversationId: input.conversationId,
        principal: ENGINE,
        command: { _tag: "ProviderSignals", sessionId: session, signals },
      } as const;
      for (let attempt = 1; ; attempt++) {
        const told = yield* Effect.exit(deps.conversations.tell(envelope));
        if (told._tag === "Success") {
          if (told.value._tag === "Rejected") {
            yield* Effect.logDebug("engine pump: a batch was refused", {
              session,
              reason: told.value.rejection.reason,
            });
          }
          return;
        }
        if (deps.stopping()) return;
        if (attempt === 1 || attempt % 10 === 0) {
          yield* Effect.logWarning("engine pump: a batch was not taken; it is told again", {
            session,
            attempt,
            cause: told.cause,
          });
        }
        yield* Effect.sleep(batchRetryMs(attempt));
      }
    });

  const resolve = (turn: TurnHandle, evidence: SendEvidence) => {
    const send = waiting.get(turn);
    if (send === undefined) return Effect.void;
    waiting.delete(turn);
    return Deferred.succeed(send.done, evidence);
  };

  const closeWaiting = (session: SessionId, words: string) =>
    Effect.forEach(
      [...waiting].filter(([, send]) => send.session === session),
      ([turn]) => resolve(turn, { _tag: "Closed", words }),
      { discard: true },
    );

  /**
   * A closing call as its record holds it: its result's pictures and a workspace picture it
   * looked at stored and named by reference.
   */
  const withPictures = (
    signal: ProviderSignal,
    pictures: ReadonlyMap<string, ReadonlyArray<SpiToolCallImage>>,
  ): Effect.Effect<ProviderSignal> =>
    Effect.gen(function* () {
      // What an answer shows is kept with its conversation before its record names them.
      if (signal.kind === "item-closed" && signal.body.kind === "note") {
        if (deps.pictures === undefined) return signal;
        const { pictures, films } = yield* deps.pictures.answer(
          ThreadId.make(input.conversationId),
          // A long answer's record holds its start; its detail holds all of it.
          signal.detail ?? signal.body.text,
          input.thread,
        );
        return {
          ...signal,
          body: {
            ...signal.body,
            ...(pictures.length === 0 ? {} : { pictures }),
            ...(films.length === 0 ? {} : { films }),
          },
        };
      }
      if (signal.kind !== "item-closed" || signal.body.kind !== "call") return signal;
      let body = signal.body;
      const images = pictures.get(signal.key);
      if (images !== undefined && body.result !== undefined) {
        const stored =
          deps.pictures === undefined
            ? { images: [], dropped: true }
            : yield* deps.pictures.results(input.thread, signal.key, images);
        body = {
          ...body,
          result: {
            ...body.result,
            ...(stored.images.length === 0 ? {} : { images: stored.images }),
            ...(stored.dropped ? { imagesDropped: true } : {}),
          },
        };
      }
      // A page it published goes to the asset store too: the record holds it by reference, the
      // same live and after a reload, however long zcp keeps its own copy.
      const published =
        body.state === "done" && body.result !== undefined ? publishedPage(body.result) : null;
      if (published !== null && deps.pictures !== undefined) {
        const kept = yield* deps.pictures.page(input.thread, signal.key, published.file);
        if (kept !== null && body.result !== undefined) {
          const publishedAt = body.endedAt ?? (yield* Clock.currentTimeMillis);
          body = {
            ...body,
            result: {
              ...body.result,
              page: {
                asset: kept.asset,
                title: published.title,
                bytes: kept.bytes,
                publishedAt,
              },
            },
          };
        }
      }
      const looked = body.shows?.imagePath;
      if (
        deps.pictures !== undefined &&
        typeof looked === "string" &&
        !looked.startsWith("mate-asset:")
      ) {
        const picture = yield* deps.pictures.looked(input.thread, signal.key, looked);
        if (picture !== null) body = { ...body, shows: { ...body.shows, ...picture } };
      }
      return body === signal.body ? signal : { ...signal, body };
    });

  const process = Effect.fnUntraced(function* (inputs: ReadonlyArray<BridgeInput>) {
    const now = yield* Clock.currentTimeMillis;
    const batches = new Map<SessionId, Array<ProviderSignal>>();
    const evidence: Array<{ readonly turn: TurnHandle; readonly evidence: SendEvidence }> = [];
    const live: Array<Effect.Effect<unknown>> = [];
    const closed: Array<{
      readonly session: SessionId;
      readonly words: string;
      readonly asked: boolean;
    }> = [];
    const pictures = new Map<string, ReadonlyArray<SpiToolCallImage>>();
    for (const next of inputs) {
      // A call's payload rides its close for the step's own rules; what it wrote, or printed, cut
      // from it once, is the one part of it stored. Its pictures never are.
      const data =
        next.kind === "event" && next.event.type === "item.completed"
          ? (next.event.payload as { readonly data?: unknown }).data
          : undefined;
      const wrote = data === undefined ? null : callRecord(data);
      const printed =
        data === undefined || wrote !== null || next.kind !== "event"
          ? null
          : callPrinted(data, next.event.toolCall);
      const record = wrote ?? (printed === null ? null : { printed });
      for (const signal of translator.step(next)) {
        const step = toCore.step(signal, now, gates.get(signal.session)?.credentialFingerprint);
        if (step.signals.length > 0) {
          const batch = batches.get(signal.session) ?? [];
          for (const one of step.signals) {
            if (
              one.kind === "turn-started" &&
              next.kind === "event" &&
              next.event.type === "turn.started"
            ) {
              const openedAt = Date.parse(next.event.createdAt);
              batch.push({ ...one, openedAt: Number.isFinite(openedAt) ? openedAt : now });
            } else if (
              data !== undefined &&
              one.kind === "item-closed" &&
              one.body.kind === "call"
            ) {
              batch.push({ ...one, data, ...(record === null ? {} : { record }) });
            } else batch.push(one);
          }
          batches.set(signal.session, batch);
        }
        evidence.push(...step.evidence);
        for (const { key, images } of step.pictures) pictures.set(key, images);
        for (const op of step.live) {
          live.push(
            op._tag === "Append"
              ? deps.live.append(input.conversationId, op.key, op.stream, op.offset, op.text)
              : op._tag === "Context"
                ? deps.live.context(input.conversationId, op.usage)
                : deps.live.settle(input.conversationId, op.key),
          );
        }
        if (step.closed !== null) closed.push({ session: signal.session, ...step.closed });
      }
    }
    // A closing call's pictures are stored first: its record names them by reference.
    for (const [session, signals] of batches) {
      batches.set(
        session,
        yield* Effect.forEach(signals, (signal) => withPictures(signal, pictures)),
      );
    }
    // 1. the boundaries, each session's in order; one not yet opened holds them.
    for (const [session, signals] of batches) {
      const gate = gates.get(session);
      if (gate === undefined || gate.state === "dropped") continue;
      if (gate.state === "held") gate.held.push(signals);
      else yield* tell(session, gate, signals);
    }
    // 2. the evidence the sends wait on.
    for (const { turn, evidence: said } of evidence) yield* resolve(turn, said);
    for (const { session, words, asked } of closed) {
      yield* closeWaiting(session, words);
      if (current === session) current = null;
      if (!asked) exited = { session, words };
      // Its boundaries are all told: nothing more of a closed session goes to the actor. One
      // still held keeps them, its exit among them, until its open commits (`openGate`).
      const gate = gates.get(session);
      if (gate?.state === "held") gate.closed = true;
      else gates.delete(session);
    }
    // 3. the live plane.
    yield* Effect.all(live, { discard: true });
    // A Stop that came before its turn had a name: the turn has one now, or never will.
    for (const signals of batches.values()) {
      for (const signal of signals)
        if (signal.kind === "turn-ended") deferredInterrupts.delete(signal.turn);
    }
    for (const { turn, evidence: said } of evidence) {
      if (said._tag !== "Accepted") deferredInterrupts.delete(turn);
    }
    if (closed.length > 0) deferredInterrupts.clear();
    for (const [turn, until] of deferredInterrupts) {
      const native = translator.nativeTurn(turn);
      if (native === undefined) continue;
      deferredInterrupts.delete(turn);
      const session = current;
      if (session === null) continue;
      const remaining = until === undefined ? 60_000 : until - (yield* Clock.currentTimeMillis);
      if (remaining <= 0) continue;
      yield* deps.provider.interruptTurn({ threadId: input.thread, turnId: native as TurnId }).pipe(
        Effect.timeout(remaining),
        Effect.catchCause(() =>
          lock.withPermits(1)(
            Effect.suspend(() => {
              const gate = gates.get(session);
              return gate?.state === "open" && current === session
                ? tell(session, gate, [{ kind: "interrupt-failed", turn }])
                : Effect.void;
            }),
          ),
        ),
        forkInSession,
      );
    }
    if (!keeping && toCore.unkept()) {
      keeping = true;
      yield* Effect.sleep(TEXT_KEPT_EVERY_MS).pipe(
        Effect.andThen(enqueue({ _tag: "keep" })),
        Effect.forkIn(deps.scope),
      );
    }
    yield* changed;
  });

  /** The words open items streamed since the record last took them go into it. */
  const keep = Effect.gen(function* () {
    keeping = false;
    const session = current;
    const gate = session === null ? undefined : gates.get(session);
    if (session === null || gate?.state !== "open") return;
    const kept = toCore.keepText(yield* Clock.currentTimeMillis);
    if (kept.length > 0) yield* tell(session, gate, kept);
  });

  const loop = yield* Queue.takeAll(inbox).pipe(
    Effect.flatMap((mail) =>
      lock.withPermits(1)(
        Effect.gen(function* () {
          const inputs = mail.flatMap((item) => (item._tag === "input" ? [item.input] : []));
          if (inputs.length > 0) yield* process(inputs);
          if (mail.some((item) => item._tag === "keep")) yield* keep;
          for (const item of mail)
            if (item._tag === "mark") yield* Deferred.succeed(item.done, void 0);
        }),
      ),
    ),
    Effect.catchCause((cause) => Effect.logWarning("engine pump: a host step failed", { cause })),
    Effect.forever,
    Effect.forkIn(deps.scope),
  );

  const enqueue = (item: Inbox) => Effect.asVoid(Queue.offer(inbox, item));

  const settled = Effect.gen(function* () {
    const done = yield* Deferred.make<void>();
    yield* enqueue({ _tag: "mark", done });
    yield* Deferred.await(done);
  });

  return {
    conversationId: input.conversationId,
    thread: input.thread,
    driver: input.driver,
    current: Effect.sync(() => current),
    begin: (session, readCredential?: Effect.Effect<string | null>) =>
      Effect.gen(function* () {
        const credentialFingerprint = readCredential ? yield* readCredential : null;
        gates.set(session, {
          state: "held",
          held: [],
          batches: 0,
          closed: false,
          readCredential,
          credentialFingerprint,
        });
        current = session;
        recording = session;
      }),
    beginSend: (turn, mode) =>
      Effect.gen(function* () {
        // Armed now, before the call: its evidence can never come first.
        const done = yield* Deferred.make<SendEvidence>();
        const gate = recording === null ? undefined : gates.get(recording);
        if (mode !== "steer" && gate?.readCredential && !loginKept) {
          gate.credentialFingerprint = yield* gate.readCredential;
        }
        waiting.set(turn, { session: recording, done });
        yield* enqueue({ _tag: "input", input: { kind: "send", turn, mode } });
        // The worker runs a handler uninterruptibly; this wait is not, so a stop never hangs on
        // a driver that says nothing.
        return Effect.interruptible(Deferred.await(done));
      }),
    record: (command) =>
      Effect.gen(function* () {
        // A call's result comes back faster than the events the driver emitted before it
        // returned (they travel the bus): it is placed after them, as the driver ordered them.
        if (command.kind === "sent" || command.kind === "send-failed") yield* deps.quiet;
        yield* enqueue({ _tag: "input", input: command });
      }),
    openGate: (session) =>
      lock.withPermits(1)(
        Effect.gen(function* () {
          const gate = gates.get(session);
          if (gate === undefined || gate.state !== "held") return;
          gate.state = "open";
          for (const signals of gate.held.splice(0)) yield* tell(session, gate, signals);
          if (gate.closed) gates.delete(session);
        }),
      ),
    discard: (session) =>
      lock
        .withPermits(1)(
          Effect.sync(() => {
            const gate = gates.get(session);
            if (gate !== undefined) {
              gate.state = "dropped";
              gate.held.length = 0;
            }
            if (current === session) current = null;
          }),
        )
        .pipe(Effect.andThen(changed)),
    exitWords: (session) =>
      Effect.gen(function* () {
        // The driver reports its session closed before its exit event reaches the host.
        yield* deps.quiet;
        yield* settled;
        return exited?.session === session ? exited.words : undefined;
      }),
    nativeTurn: (turn) => Effect.sync(() => translator.nativeTurn(turn)),
    interruptOrDefer: (turn, until?: number) =>
      lock.withPermits(1)(
        Effect.gen(function* () {
          yield* enqueue({ _tag: "input", input: { kind: "interrupt", turn } });
          const native = translator.nativeTurn(turn);
          if (native === undefined) deferredInterrupts.set(turn, until);
          return native;
        }),
      ),
    nativeRequest: (key) => Effect.sync(() => translator.nativeRequest(key)),
    nativeWork: (key) => Effect.sync(() => translator.nativeWork(key)),
    itemOfNative: (nativeId) => Effect.sync(() => translator.itemOfNative(nativeId)),
    liveWork: Effect.sync(() => toCore.liveWork()),
    restingWork: Effect.sync(() => toCore.restingWork()),
    keepWords: lock.withPermits(1)(
      Effect.gen(function* () {
        const session = current;
        const gate = session === null ? undefined : gates.get(session);
        if (session === null || gate?.state !== "open") return;
        const closes = toCore.cutText(yield* Clock.currentTimeMillis);
        if (closes.length > 0) yield* tell(session, gate, closes);
      }),
    ),
    forkInSession,
    updateBlockers: lock.withPermits(1)(
      Effect.gen(function* () {
        const blockers: string[] = [];
        if (waiting.size > 0) blockers.push("pending provider callback");
        if (deferredInterrupts.size > 0) blockers.push("pending interrupt");
        if (sessionCalls > 0) blockers.push("live provider call");
        if (toCore.liveWork() > 0) blockers.push("live background work");
        if ([...gates.values()].some((gate) => gate.state === "held"))
          blockers.push("session opening");
        if ((yield* Queue.size(inbox)) > 0) blockers.push("pending provider events");
        return blockers;
      }),
    ),
    idle: lock.withPermits(1)(
      Effect.sync(
        () =>
          current === null &&
          waiting.size === 0 &&
          deferredInterrupts.size === 0 &&
          sessionCalls === 0 &&
          [...gates.values()].every((gate) => gate.state === "dropped"),
      ),
    ),
    close: Effect.asVoid(Fiber.interrupt(loop)),
    offer: (event) => enqueue({ _tag: "input", input: { kind: "event", event } }),
    settled,
  } satisfies SessionHost;
});
