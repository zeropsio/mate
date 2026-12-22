/**
 * Voice — dictation on the key of the person who added it (`VoiceKeys`), through OpenAI
 * (`OpenAiVoice`). A transcript is an answer to the page that asked: nothing here writes into a
 * conversation, and neither the recording nor its text is kept.
 *
 * @module voice/Voice
 */
import {
  SessionSubject,
  VoiceError,
  type VoiceLanguage,
  type VoiceRefusal,
  type VoiceSetKeyInput,
  type VoiceState,
  type VoiceTranscribeInput,
  type VoiceTranscript,
  zeropsUserIdOf,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import { OpenAiVoice } from "./OpenAiVoice.ts";
import { type VoiceKeyState, VoiceKeys } from "./VoiceKeys.ts";

export class Voice extends Context.Service<
  Voice,
  {
    readonly state: (subject: string) => Stream.Stream<VoiceState>;
    /** Keeps the key once OpenAI lets it write speech down; another person's stays theirs. */
    readonly setKey: (subject: string, input: VoiceSetKeyInput) => Effect.Effect<void, VoiceError>;
    readonly setLanguage: (
      subject: string,
      language: VoiceLanguage,
    ) => Effect.Effect<void, VoiceError>;
    readonly removeKey: (subject: string) => Effect.Effect<void, VoiceError>;
    readonly transcribe: (
      subject: string,
      input: VoiceTranscribeInput,
    ) => Effect.Effect<VoiceTranscript, VoiceError>;
  }
>()("t3/voice/Voice") {}

/** The key as `subject` may know it. */
export const voiceStateOf = (subject: string, keyState: VoiceKeyState): VoiceState => {
  const stored = Option.getOrUndefined(keyState.stored);
  if (stored === undefined) return { key: null };
  const addedBy = zeropsUserIdOf(SessionSubject.make(stored.addedBy));
  return {
    key: {
      mine: stored.addedBy === subject,
      hint: stored.key.slice(-4),
      addedAt: stored.addedAt,
      ...(addedBy === undefined ? {} : { addedBy }),
      ...(stored.language === undefined ? {} : { language: stored.language }),
      ...(keyState.refused === undefined ? {} : { refused: keyState.refused }),
    },
  };
};

const noKey = () =>
  new VoiceError({
    refusal: "no-key",
    detail: "Add an OpenAI key in this Mate's settings to dictate.",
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
/** The refusals of a recording OpenAI did hear on this key. */
const ABOUT_THE_RECORDING: ReadonlySet<VoiceRefusal> = new Set([
  "nothing-heard",
  "language-unclear",
]);

export const make = Effect.gen(function* () {
  const keys = yield* VoiceKeys;
  const openai = yield* OpenAiVoice;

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
          ABOUT_THE_KEY.has(error.refusal)
            ? keys.heard(key, error.refusal)
            : ABOUT_THE_RECORDING.has(error.refusal)
              ? keys.heard(key, undefined)
              : Effect.void,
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
    setLanguage: (subject, language) => Effect.andThen(usableKey(subject), keys.speaks(language)),
    removeKey: (subject) => Effect.andThen(notAnothers(subject), keys.remove),
    transcribe: (subject, input) =>
      Effect.gen(function* () {
        const { key, language } = yield* usableKey(subject);
        if (language === undefined) return yield* Effect.fail(noLanguage());
        const audio = Buffer.from(input.audio, "base64");
        const text = yield* heard(key)(
          openai.transcribe(key, { audio, type: input.type, language, names: input.names }),
        );
        return { text };
      }),
  });
});

export const layer = Layer.effect(Voice, make);
