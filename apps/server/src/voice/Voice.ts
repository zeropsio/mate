/**
 * Voice — a call with the Mate on the key of the person who added it (`VoiceKeys`), through OpenAI
 * (`OpenAiVoice`, held by `VoiceCalls`). What a call is told to be and what it may do are fixed here;
 * nothing here writes into a conversation, and no sound passes through the Mate.
 *
 * @module voice/Voice
 */
import {
  SessionSubject,
  VoiceError,
  type VoiceCallOpened,
  type VoiceCallOpenInput,
  type VoiceCallState,
  type VoiceCallTrace,
  type VoiceRefusal,
  type VoiceSetKeyInput,
  type VoiceSetSpeechInput,
  type VoiceSound,
  type VoiceState,
  zeropsUserIdOf,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import * as ServerSettings from "../serverSettings.ts";
import { callSessionBody } from "./callPrompts.ts";
import { OpenAiVoice } from "./OpenAiVoice.ts";
import * as VoiceCallsModule from "./VoiceCalls.ts";
import { type VoiceKeyState, VoiceKeys } from "./VoiceKeys.ts";

export class Voice extends Context.Service<
  Voice,
  {
    readonly state: (subject: string) => Stream.Stream<VoiceState>;
    /** Keeps the key once OpenAI takes it; another person's stays theirs. */
    readonly setKey: (subject: string, input: VoiceSetKeyInput) => Effect.Effect<void, VoiceError>;
    readonly setSpeech: (
      subject: string,
      speech: VoiceSetSpeechInput,
    ) => Effect.Effect<void, VoiceError>;
    readonly removeKey: (subject: string) => Effect.Effect<void, VoiceError>;
    readonly openCall: (
      subject: string,
      input: VoiceCallOpenInput,
    ) => Effect.Effect<VoiceCallOpened, VoiceError>;
    /** The page's call is over: hung up here too, and one line of numbers stays in the log. */
    readonly callEnded: (
      subject: string,
      callId: string,
      trace: VoiceCallTrace,
    ) => Effect.Effect<void>;
    /** The person's call as the server holds it; says when the server ended it. */
    readonly watchCall: (
      subject: string,
      callId: string,
    ) => Stream.Stream<VoiceCallState, VoiceError>;
  }
>()("t3/voice/Voice") {}

/** The voice a call speaks with: the picked one, else this. */
const soundOf = (stored: { readonly sound?: VoiceSound | undefined }): VoiceSound =>
  stored.sound ?? "vesper";

/** The key as `subject` may know it. */
export const voiceStateOf = (subject: string, keyState: VoiceKeyState): VoiceState => {
  const stored = Option.getOrUndefined(keyState.stored);
  if (stored === undefined) return { key: null };
  const addedBy = zeropsUserIdOf(SessionSubject.make(stored.addedBy));
  return {
    key: {
      mine: stored.addedBy === subject,
      ...(stored.addedBy === subject ? { hint: stored.key.slice(-4) } : {}),
      addedAt: stored.addedAt,
      ...(addedBy === undefined ? {} : { addedBy }),
      ...(stored.language === undefined ? {} : { language: stored.language }),
      sound: soundOf(stored),
      ...(keyState.refused === undefined ? {} : { refused: keyState.refused.refusal }),
      // The limit is a fact of the key's own OpenAI account, so only its person is told which.
      ...(stored.addedBy !== subject || keyState.refused?.limit === undefined
        ? {}
        : { limit: keyState.refused.limit }),
    },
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
    detail: "Only this Mate's owner uses voice here, on their own OpenAI key.",
  });

const noLanguage = () =>
  new VoiceError({
    refusal: "no-language",
    detail: "Choose the language you speak in this Mate's Voice settings.",
  });

/** The refusals that are about the key itself, shown beside it until a use succeeds. */
const ABOUT_THE_KEY: ReadonlySet<VoiceRefusal> = new Set([
  "key-refused",
  "model-refused",
  "no-credit",
]);

export const make = Effect.gen(function* () {
  const keys = yield* VoiceKeys;
  const openai = yield* OpenAiVoice;
  const calls = yield* VoiceCallsModule.VoiceCalls;
  const settings = yield* ServerSettings.ServerSettingsService;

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

  /** Passes for the Mate's owner: a key anybody else adds would not be there. */
  const theirs = (subject: string) =>
    Effect.flatMap(keys.keepsFor(subject), (kept) =>
      kept ? notAnothers(subject) : Effect.fail(notYours()),
    );

  /** Passes unless the key there is another person's. */
  const notAnothers = (subject: string) =>
    Effect.flatMap(keys.current, (now) =>
      Option.exists(now.stored, (stored) => stored.addedBy !== subject)
        ? Effect.fail(notYours())
        : Effect.void,
    );

  /** Marks the key by OpenAI's answer on one use of it. */
  const heard =
    (key: string) =>
    <A>(effect: Effect.Effect<A, VoiceError>) =>
      effect.pipe(
        Effect.tap(() => keys.heard(key, undefined)),
        Effect.tapError((error) =>
          ABOUT_THE_KEY.has(error.refusal) ? keys.heard(key, error) : Effect.void,
        ),
      );

  return Voice.of({
    state: (subject) => Stream.map(keys.changes, (keyState) => voiceStateOf(subject, keyState)),
    setKey: (subject, input) =>
      Effect.gen(function* () {
        yield* theirs(subject);
        const trimmed = input.key.trim();
        yield* openai.check(trimmed);
        // OpenAI took its time: the Mate may have gone to someone else meanwhile.
        yield* theirs(subject);
        yield* keys.set(subject, trimmed, input.language);
      }),
    setSpeech: (subject, speech) => Effect.andThen(usableKey(subject), keys.speaks(speech)),
    removeKey: (subject) => Effect.andThen(notAnothers(subject), keys.remove),
    openCall: (subject, { offer, takesOver, ...input }) =>
      Effect.gen(function* () {
        const stored = yield* usableKey(subject);
        const { key, language } = stored;
        if (language === undefined) return yield* Effect.fail(noLanguage());
        const persona = yield* settings.getSettings.pipe(
          Effect.map((now) => now.persona?.instructions),
          // The Mate talks without its persona rather than not at all.
          Effect.orElseSucceed(() => undefined),
        );
        const session = callSessionBody({
          input,
          language,
          sound: soundOf(stored),
          persona,
        });
        return yield* calls.open(
          subject,
          key,
          heard(key)(openai.openCall(key, session, offer)),
          takesOver,
        );
      }),
    callEnded: (subject, callId, trace) =>
      Effect.flatMap(Effect.option(usableKey(subject)), (usable) =>
        calls.told(
          subject,
          Option.map(usable, ({ key }) => key),
          callId,
          trace,
        ),
      ),
    watchCall: (subject, callId) =>
      Stream.unwrap(Effect.map(usableKey(subject), ({ key }) => calls.watch(subject, key, callId))),
  });
});

export const layer = Layer.effect(Voice, make).pipe(Layer.provide(VoiceCallsModule.layer));
