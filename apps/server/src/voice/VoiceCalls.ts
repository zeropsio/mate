/**
 * VoiceCalls — the one call of this Mate: opened at OpenAI on its person's key, held while their
 * page listens, and hung up by the server when the page is gone, the key or the Mate is no longer
 * theirs, a newer call begins, or it lasted as long as a call may.
 *
 * The sound goes between the page and OpenAI; the page ends a call by itself over its own channel.
 * What is here is the end the page cannot do, so that a session nobody hears never goes on costing.
 *
 * @module voice/VoiceCalls
 */
import type {
  VoiceCallEnd,
  VoiceCallOpened,
  VoiceCallState,
  VoiceCallTrace,
  VoiceError,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { forLog, OpenAiVoice } from "./OpenAiVoice.ts";
import { VoiceKeys } from "./VoiceKeys.ts";

/** How long a call goes on with nobody listening to it: a page's link comes back within it. */
const UNHEARD = Duration.seconds(20);
/** The longest a call lasts, whatever the page does. */
const LONGEST = Duration.hours(2);
/** How long the page of a call the server ended has to tell how it went. */
const TELLS_WITHIN = Duration.seconds(15);
/** Ended calls remembered, so a page coming back late is told how its call ended. */
const ENDED_KEPT = 32;

interface Call {
  readonly callId: string;
  readonly subject: string;
  readonly key: string;
  readonly state: SubscriptionRef.SubscriptionRef<VoiceCallState>;
  /** How it went, once its page tells it. */
  readonly trace: Deferred.Deferred<VoiceCallTrace>;
  listeners: number;
  /** Counts down while nobody listens. */
  unheard: Fiber.Fiber<void> | null;
}

export class VoiceCalls extends Context.Service<
  VoiceCalls,
  {
    /** Opens `subject`'s call by `ask` and ends the one before it, once the new one stands. */
    readonly open: (
      subject: string,
      key: string,
      ask: Effect.Effect<VoiceCallOpened, VoiceError>,
    ) => Effect.Effect<VoiceCallOpened, VoiceError>;
    /** Listens to a call: `ended: null`, then why it ended. The last to leave starts its end. */
    readonly watch: (subject: string, key: string, callId: string) => Stream.Stream<VoiceCallState>;
    /**
     * `subject`'s page ended its call, or saw it end, and tells how it went. A call this server
     * never held (it began anew under it) is hung up on `subject`'s own key, when they have one.
     */
    readonly told: (
      subject: string,
      key: Option.Option<string>,
      callId: string,
      trace: VoiceCallTrace,
    ) => Effect.Effect<void>;
  }
>()("t3/voice/VoiceCalls") {}

const ON: VoiceCallState = { ended: null };

export const make = Effect.gen(function* () {
  const openai = yield* OpenAiVoice;
  const keys = yield* VoiceKeys;
  const scope = yield* Effect.scope;
  const oneAtATime = yield* Semaphore.make(1);
  let current: Call | null = null;
  const ended = new Map<string, VoiceCallEnd>();
  /** Ended, and its line in the log still to come. */
  const untold = new Set<Call>();

  const hangUp = (key: string, callId: string) =>
    openai.hangUp(key, callId).pipe(
      Effect.retry({ schedule: Schedule.exponential("500 millis"), times: 3 }),
      Effect.catch((error) =>
        Effect.as(
          Effect.logWarning("voice: a call could not be hung up", { refusal: error.refusal }),
          null,
        ),
      ),
    );

  /** Hangs up, and writes the call's one line: numbers and OpenAI's error, never what was said. */
  const close = (call: Call, server: VoiceCallEnd) =>
    Effect.gen(function* () {
      untold.add(call);
      const hungUp = yield* hangUp(call.key, call.callId);
      const told = yield* Effect.timeoutOption(Deferred.await(call.trace), TELLS_WITHIN);
      untold.delete(call);
      const { error, ...trace } = Option.getOrElse(told, () => ({ why: null, error: undefined }));
      yield* Effect.logInfo("voice: a call ended", {
        callId: call.callId,
        server,
        hungUp,
        ...trace,
        ...(error === undefined
          ? {}
          : {
              error: {
                code: forLog(error.code),
                param: forLog(error.param ?? ""),
                message: forLog(error.message ?? ""),
              },
            }),
      });
    }).pipe(Effect.forkIn(scope), Effect.asVoid);

  const end = (call: Call, why: VoiceCallEnd) =>
    Effect.suspend(() => {
      if (ended.has(call.callId)) return Effect.void;
      ended.set(call.callId, why);
      for (const old of ended.keys()) {
        if (ended.size <= ENDED_KEPT) break;
        ended.delete(old);
      }
      if (current === call) current = null;
      return Effect.andThen(SubscriptionRef.set(call.state, { ended: why }), close(call, why));
    });

  const after = (wait: Duration.Duration, call: Call, why: VoiceCallEnd) =>
    Effect.forkIn(Effect.andThen(Effect.sleep(wait), end(call, why)), scope);

  /** Counts down to the end while nobody listens. */
  const leftAlone = (call: Call) =>
    Effect.map(after(UNHEARD, call, "left"), (fiber) => {
      call.unheard = fiber;
    });

  const callOf = (subject: string, key: string, callId: string) =>
    Effect.gen(function* () {
      const call: Call = {
        callId,
        subject,
        key,
        state: yield* SubscriptionRef.make(ON),
        trace: yield* Deferred.make<VoiceCallTrace>(),
        listeners: 0,
        unheard: null,
      };
      return call;
    });

  const hold = (subject: string, key: string, callId: string) =>
    Effect.gen(function* () {
      const call = yield* callOf(subject, key, callId);
      current = call;
      yield* after(LONGEST, call, "longest");
      return call;
    });

  /** The key went, or the Mate did: whoever is on a call is no longer the one it is for. */
  yield* keys.changes.pipe(
    Stream.runForEach((now) =>
      Effect.suspend(() => {
        const call = current;
        return call === null || Option.exists(now.stored, ({ key }) => key === call.key)
          ? Effect.void
          : end(call, "key-removed");
      }),
    ),
    Effect.forkIn(scope),
  );

  return VoiceCalls.of({
    open: (subject, key, ask) =>
      oneAtATime.withPermits(1)(
        // Asked and written down as one: a page gone meanwhile leaves no session nobody knows of.
        Effect.uninterruptible(
          Effect.gen(function* () {
            const opened = yield* ask;
            const before = current;
            const call = yield* hold(subject, key, opened.callId);
            if (before !== null) yield* end(before, "moved");
            // The key may have gone while OpenAI answered.
            const now = yield* keys.current;
            if (!Option.exists(now.stored, (stored) => stored.key === key))
              yield* end(call, "key-removed");
            else yield* leftAlone(call);
            return opened;
          }),
        ),
      ),
    told: (subject, key, callId, trace) =>
      Effect.gen(function* () {
        const held = [current, ...untold].find((each) => each?.callId === callId);
        if (held == null && (ended.has(callId) || Option.isNone(key))) return;
        const call = held ?? (yield* callOf(subject, Option.getOrThrow(key), callId));
        if (call.subject !== subject) return;
        yield* Deferred.succeed(call.trace, trace);
        yield* end(call, "left");
      }),
    watch: (subject, key, callId) =>
      Stream.unwrap(
        Effect.gen(function* () {
          const why = ended.get(callId);
          if (why !== undefined) return Stream.make<[VoiceCallState]>({ ended: why });
          // The Mate's server began anew under a call: its page still holds it, so it is held again.
          if (current !== null && current.callId !== callId) {
            ended.set(callId, "moved");
            yield* Effect.forkIn(hangUp(key, callId), scope);
            return Stream.make<[VoiceCallState]>({ ended: "moved" });
          }
          const call = current ?? (yield* hold(subject, key, callId));
          return Stream.unwrap(
            Effect.as(
              Effect.acquireRelease(
                Effect.suspend(() => {
                  call.listeners += 1;
                  const waiting = call.unheard;
                  call.unheard = null;
                  return waiting === null ? Effect.void : Fiber.interrupt(waiting);
                }),
                () =>
                  Effect.suspend(() => {
                    call.listeners -= 1;
                    return call.listeners === 0 && !ended.has(callId)
                      ? leftAlone(call)
                      : Effect.void;
                  }),
              ),
              SubscriptionRef.changes(call.state).pipe(
                Stream.takeUntil((state) => state.ended !== null),
              ),
            ),
          );
        }),
      ),
  });
});

export const layer = Layer.effect(VoiceCalls, make);
