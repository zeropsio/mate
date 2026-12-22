/**
 * Voice — dictation and live calls on the key of the person who added it (`VoiceKeys`), through
 * OpenAI (`OpenAiVoice`). The Mate's agent stays the only mind: a call's turn detection never
 * answers by itself, and what the voice says is the agent's own answer, said word for word.
 *
 * One call per Mate: a new one ends the one before. A call lasts as long as the stream that opened
 * it and the Mate hangs it up when that ends, at {@link VOICE_CALL_MAX_MINUTES}, when the key is
 * removed or replaced, or when its person no longer acts in the Mate.
 *
 * @module voice/Voice
 */
import {
  VOICE_CALL_MAX_MINUTES,
  type VoiceCallEndReason,
  type VoiceCallEvent,
  type VoiceCallInput,
  VoiceError,
  type VoiceLanguage,
  type VoiceSetKeyInput,
  type VoiceState,
  type VoiceTranscribeInput,
  type VoiceTranscript,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { mateActingChanges, mateActingOf } from "../zerops/mateActing.ts";
import { OpenAiVoice } from "./OpenAiVoice.ts";
import { type VoiceKeyState, VoiceKeys } from "./VoiceKeys.ts";

export class Voice extends Context.Service<
  Voice,
  {
    readonly state: (subject: string) => Stream.Stream<VoiceState>;
    readonly setKey: (subject: string, input: VoiceSetKeyInput) => Effect.Effect<void, VoiceError>;
    readonly setLanguage: (
      subject: string,
      language: VoiceLanguage | null,
    ) => Effect.Effect<void, VoiceError>;
    readonly removeKey: Effect.Effect<void, VoiceError>;
    readonly transcribe: (
      subject: string,
      input: VoiceTranscribeInput,
    ) => Effect.Effect<VoiceTranscript, VoiceError>;
    readonly call: (
      subject: string,
      input: VoiceCallInput,
    ) => Stream.Stream<VoiceCallEvent, VoiceError>;
  }
>()("t3/voice/Voice") {}

/** The key as `subject` may know it. */
export const voiceStateOf = (
  subject: string,
  keyState: VoiceKeyState,
  calling: boolean,
): VoiceState => {
  const stored = Option.getOrUndefined(keyState.stored);
  return {
    key:
      stored === undefined
        ? null
        : {
            mine: stored.addedBy === subject,
            hint: stored.key.slice(-4),
            addedAt: stored.addedAt,
            ...(stored.language === undefined ? {} : { language: stored.language }),
            ...(keyState.refused === undefined ? {} : { refused: keyState.refused }),
          },
    calling,
  };
};

const noKey = () =>
  new VoiceError({
    refusal: "no-key",
    detail: "Add an OpenAI key in this Mate's settings to talk with it.",
  });
const notYours = () =>
  new VoiceError({
    refusal: "not-yours",
    detail: "Voice here runs on another person's OpenAI key; only they talk with this Mate.",
  });

/** The longest a call lasts. */
const CALL_LIMIT = Duration.minutes(VOICE_CALL_MAX_MINUTES);

export const make = Effect.gen(function* () {
  const keys = yield* VoiceKeys;
  const openai = yield* OpenAiVoice;
  /** The open call's end, if one is open. */
  const open = yield* SubscriptionRef.make<Deferred.Deferred<VoiceCallEndReason> | undefined>(
    undefined,
  );

  /** The key `subject` may use, with what they speak, or why not. */
  const usableKey = (subject: string) =>
    Effect.flatMap(keys.current, (now) => {
      const stored = Option.getOrUndefined(now.stored);
      return stored === undefined
        ? Effect.fail(noKey())
        : stored.addedBy !== subject
          ? Effect.fail(notYours())
          : Effect.succeed(stored);
    });

  /** Marks the key by OpenAI's answer on one use of it. */
  const heard =
    (key: string) =>
    <A>(effect: Effect.Effect<A, VoiceError>) =>
      effect.pipe(
        Effect.tap(() => keys.heard(key, undefined)),
        Effect.tapError((error) =>
          error.refusal === "key-refused" || error.refusal === "no-credit"
            ? keys.heard(key, error.refusal)
            : Effect.void,
        ),
      );

  return Voice.of({
    state: (subject) =>
      keys.changes.pipe(
        Stream.zipLatest(SubscriptionRef.changes(open)),
        Stream.map(([keyState, call]) => voiceStateOf(subject, keyState, call !== undefined)),
      ),
    setKey: (subject, input) =>
      Effect.gen(function* () {
        const trimmed = input.key.trim();
        yield* openai.check(trimmed);
        yield* keys.set(subject, trimmed, input.language);
      }),
    setLanguage: (subject, language) => Effect.andThen(usableKey(subject), keys.speaks(language)),
    removeKey: keys.remove,
    transcribe: (subject, input) =>
      Effect.gen(function* () {
        const { key, language } = yield* usableKey(subject);
        const audio = Buffer.from(input.audio, "base64");
        const text = yield* heard(key)(openai.transcribe(key, audio, input.type, language));
        return { text };
      }),
    call: (subject, input) =>
      Stream.unwrap(
        Effect.gen(function* () {
          const { key, language } = yield* usableKey(subject);
          const actingNow = yield* mateActingOf(subject);
          const actingMoved = yield* mateActingChanges;
          const end = yield* Deferred.make<VoiceCallEndReason>();
          const previous = yield* SubscriptionRef.getAndSet(open, end);
          if (previous !== undefined) yield* Deferred.succeed(previous, "moved");
          yield* Effect.addFinalizer(() =>
            SubscriptionRef.update(open, (current) => (current === end ? undefined : current)),
          );
          const call = yield* Effect.acquireRelease(
            heard(key)(openai.openCall(key, input.sdp, language)),
            (opened) => openai.hangUp(key, opened.callId),
          );
          const endsAt = DateTime.formatIso(DateTime.addDuration(yield* DateTime.now, CALL_LIMIT));
          const keyGone = keys.changes.pipe(
            Stream.filter((now) => Option.getOrUndefined(now.stored)?.key !== key),
            Stream.runHead,
            Effect.as<VoiceCallEndReason>("key-gone"),
          );
          const accessGone = actingMoved.pipe(
            Stream.mapEffect(() => actingNow),
            Stream.filter((acting) => acting !== "acts"),
            Stream.runHead,
            Effect.as<VoiceCallEndReason>("access-gone"),
          );
          const ended = Effect.raceAll([
            Deferred.await(end),
            Effect.as(Effect.sleep(CALL_LIMIT), "time-limit" as const),
            keyGone,
            accessGone,
          ]);
          return Stream.concat(
            Stream.succeed<VoiceCallEvent>({ type: "answer", sdp: call.sdp, endsAt }),
            Stream.fromEffect(
              Effect.map(ended, (reason): VoiceCallEvent => ({ type: "ended", reason })),
            ),
          );
        }),
      ),
  });
});

export const layer = Layer.effect(Voice, make);
