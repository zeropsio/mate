/**
 * VoiceCalls — the one call of this Mate: opened at OpenAI on its person's key, and hung up by the
 * server when its page says that it is over, the key or the Mate is no longer theirs, a newer call
 * begins, no page ever took it up, or it lasted as long as a call may.
 *
 * The sound goes between the page and OpenAI. A page whose link to this server is gone may still
 * hold a good call, so its silence here ends nothing: OpenAI closes a session whose line is lost.
 *
 * @module voice/VoiceCalls
 */
import {
  type VoiceCallEnd,
  type VoiceCallOpened,
  type VoiceCallState,
  type VoiceCallTrace,
  VoiceError,
  type VoiceRefusal,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { forLog, OpenAiVoice } from "./OpenAiVoice.ts";
import { VoiceKeys } from "./VoiceKeys.ts";

/** A page listens as soon as it has the answer: by then it never got it, and nobody is on the line. */
const TAKEN_UP_WITHIN = Duration.minutes(2);
/** The longest one session lasts, whatever the page does; the page ends the call by its own beginning. */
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
  /** The call it goes on with, its line lost. */
  readonly takesOver: string | null;
  /** Its page has listened to it. */
  takenUp: boolean;
}

/** A call that is over. */
interface Ended {
  readonly why: VoiceCallEnd;
  readonly subject: string;
  /** Its line in the log has what its page tells. */
  told: boolean;
}

/** What a page tells of its call, as the log takes it: numbers and OpenAI's error. */
const inLog = ({ error, ...trace }: VoiceCallTrace) => ({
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

export class VoiceCalls extends Context.Service<
  VoiceCalls,
  {
    /**
     * Opens `subject`'s call by `ask` and ends the one before it, once the new one stands. A page
     * that goes on with a call it lost (`takesOver`) does not take it from where it went since.
     */
    readonly open: (
      subject: string,
      key: string,
      ask: Effect.Effect<VoiceCallOpened, VoiceError>,
      takesOver?: string,
    ) => Effect.Effect<VoiceCallOpened, VoiceError>;
    /** Listens to a call: `ended: null`, then why it ended. */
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
  const ended = new Map<string, Ended>();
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
      const hungUp = yield* hangUp(call.key, call.callId);
      const told = yield* Effect.timeoutOption(Deferred.await(call.trace), TELLS_WITHIN);
      untold.delete(call);
      const past = ended.get(call.callId);
      if (past !== undefined && Option.isSome(told)) past.told = true;
      yield* Effect.logInfo("voice: a call ended", {
        callId: call.callId,
        server,
        hungUp,
        ...(Option.isSome(told) ? inLog(told.value) : { why: null }),
      });
    }).pipe(Effect.forkIn(scope), Effect.asVoid);

  const over = (callId: string, subject: string, why: VoiceCallEnd) => {
    ended.set(callId, { why, subject, told: false });
    for (const old of ended.keys()) {
      if (ended.size <= ENDED_KEPT) break;
      ended.delete(old);
    }
  };

  const end = (call: Call, why: VoiceCallEnd) =>
    Effect.suspend(() => {
      if (ended.has(call.callId)) return Effect.void;
      over(call.callId, call.subject, why);
      untold.add(call);
      if (current === call) current = null;
      return Effect.andThen(SubscriptionRef.set(call.state, { ended: why }), close(call, why));
    });

  /** Why no page may go on with `callId`; `null` where it may, also when this server began anew. */
  const overFor = (callId: string): VoiceRefusal | null => {
    // It is on, or a try of its page is whose answer was lost.
    if (current?.callId === callId || current?.takesOver === callId) return null;
    const why = ended.get(callId)?.why;
    if (why === "key-removed") return "no-key";
    if (why === "longest" || why === "moved") return why;
    return current === null ? null : "moved";
  };

  const after = (wait: Duration.Duration, call: Call, why: VoiceCallEnd) =>
    Effect.forkIn(Effect.andThen(Effect.sleep(wait), end(call, why)), scope);

  const callOf = (subject: string, key: string, callId: string, takesOver: string | null = null) =>
    Effect.gen(function* () {
      const call: Call = {
        callId,
        subject,
        key,
        state: yield* SubscriptionRef.make(ON),
        trace: yield* Deferred.make<VoiceCallTrace>(),
        takesOver,
        takenUp: false,
      };
      return call;
    });

  const hold = (subject: string, key: string, callId: string, takesOver: string | null = null) =>
    Effect.gen(function* () {
      const call = yield* callOf(subject, key, callId, takesOver);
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
    open: (subject, key, ask, takesOver) =>
      oneAtATime.withPermits(1)(
        // Asked and written down as one: a page gone meanwhile leaves no session nobody knows of.
        Effect.uninterruptible(
          Effect.gen(function* () {
            const refused = () => {
              const refusal = takesOver === undefined ? null : overFor(takesOver);
              return refusal && new VoiceError({ refusal, detail: "This call is over." });
            };
            const early = refused();
            if (early !== null) return yield* early;
            const opened = yield* ask;
            // Another window may have come back to its own call while OpenAI answered.
            const late = refused();
            if (late !== null) {
              yield* Effect.forkIn(hangUp(key, opened.callId), scope);
              return yield* late;
            }
            const before = current;
            const call = yield* hold(subject, key, opened.callId, takesOver);
            if (before !== null) yield* end(before, "moved");
            // The key may have gone while OpenAI answered.
            const now = yield* keys.current;
            if (!Option.exists(now.stored, (stored) => stored.key === key))
              yield* end(call, "key-removed");
            yield* Effect.sleep(TAKEN_UP_WITHIN).pipe(
              Effect.andThen(
                Effect.suspend(() => (call.takenUp ? Effect.void : end(call, "left"))),
              ),
              Effect.forkIn(scope),
            );
            return opened;
          }),
        ),
      ),
    told: (subject, key, callId, trace) =>
      Effect.gen(function* () {
        const held = [current, ...untold].find((each) => each?.callId === callId);
        const past = ended.get(callId);
        if (held == null && past !== undefined) {
          // Its link was gone when the call ended: what it tells still goes beside the call's line.
          if (past.subject !== subject || past.told) return;
          past.told = true;
          return yield* Effect.logInfo("voice: a call told late", {
            callId,
            server: past.why,
            ...inLog(trace),
          });
        }
        if (held == null && Option.isNone(key)) return;
        const call = held ?? (yield* callOf(subject, Option.getOrThrow(key), callId));
        if (call.subject !== subject) return;
        yield* Deferred.succeed(call.trace, trace);
        yield* end(call, "left");
      }),
    watch: (subject, key, callId) =>
      Stream.unwrap(
        Effect.gen(function* () {
          const why = ended.get(callId)?.why;
          if (why !== undefined) return Stream.make<[VoiceCallState]>({ ended: why });
          // The Mate's server began anew under a call: its page still holds it, so it is held again.
          if (current !== null && current.callId !== callId) {
            over(callId, subject, "moved");
            yield* Effect.forkIn(hangUp(key, callId), scope);
            return Stream.make<[VoiceCallState]>({ ended: "moved" });
          }
          const call = current ?? (yield* hold(subject, key, callId));
          call.takenUp = true;
          return SubscriptionRef.changes(call.state).pipe(
            Stream.takeUntil((state) => state.ended !== null),
          );
        }),
      ),
  });
});

export const layer = Layer.effect(VoiceCalls, make);
