/**
 * Voice: dictation into the composer, on the OpenAI key of the person who added it. The key never
 * crosses this wire towards a client: a client learns only whether there is one, whose it is to
 * use, and its last characters.
 *
 * @module voice
 */
import * as Schema from "effect/Schema";

import { ZeropsUserId } from "./auth.ts";

/** The longest a recording for dictation may be, as base64 (about 25 minutes at 32 kbit/s, under OpenAI's 25 MB). */
export const VOICE_TRANSCRIBE_MAX_BASE64 = 8_000_000;

/** The most names a dictation carries, and the longest one. */
export const VOICE_NAMES_MAX = 60;
export const VOICE_NAME_MAX_CHARS = 80;

/** The languages a person may say they speak, as ISO 639-1 codes. */
export const VoiceLanguage = Schema.Literals([
  "cs",
  "sk",
  "en",
  "de",
  "pl",
  "uk",
  "hu",
  "fr",
  "es",
  "it",
  "pt",
  "nl",
  "sv",
  "ro",
]);
export type VoiceLanguage = typeof VoiceLanguage.Type;

/** What a recording for dictation may be. */
export const VoiceAudioType = Schema.Literals([
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/wav",
]);
export type VoiceAudioType = typeof VoiceAudioType.Type;

/** Why voice did not do what was asked, as the person can act on it. */
export const VoiceRefusal = Schema.Literals([
  /** No key is added on this Mate. */
  "no-key",
  /** The Mate, or the key on it, is another person's: only they use voice there. */
  "not-yours",
  /** The key's person never said which language they speak. */
  "no-language",
  /** OpenAI does not accept the key. */
  "key-refused",
  /** OpenAI knows the key, but the key may not use the model that writes speech down. */
  "model-refused",
  /** OpenAI accepts the key but its account has no credit or hit its limit. */
  "no-credit",
  /** OpenAI turns requests away for now: too many at once, or it is overloaded. */
  "too-busy",
  /** The recording holds no speech. */
  "nothing-heard",
  /** Speech in no language OpenAI is sure of: its text would be a guess. */
  "language-unclear",
  /** OpenAI did not answer, or answered with an error of its own. */
  "openai-failed",
  /** The Mate could not keep or read the key. */
  "storage-failed",
]);
export type VoiceRefusal = typeof VoiceRefusal.Type;

export class VoiceError extends Schema.TaggedError<VoiceError>()("VoiceError", {
  refusal: VoiceRefusal,
  detail: Schema.String,
}) {
  override get message(): string {
    return this.detail;
  }
}

/** The key as a client may know it: never its value. */
export const VoiceKeyView = Schema.Struct({
  /** The person asking added it, so voice is theirs to use. */
  mine: Schema.Boolean,
  /** The key's last four characters, to tell it from another. */
  hint: Schema.String,
  addedAt: Schema.String,
  /** Who added it, where the Mate knows them as a Zerops person. */
  addedBy: Schema.optionalKey(ZeropsUserId),
  /** What its person speaks; absent on a key kept before it was asked for. */
  language: Schema.optionalKey(VoiceLanguage),
  /** OpenAI turned it down after it was added: set again or replaced. */
  refused: Schema.optionalKey(VoiceRefusal),
});
export type VoiceKeyView = typeof VoiceKeyView.Type;

/** Voice on this Mate, for one person. */
export const VoiceState = Schema.Struct({
  key: Schema.NullOr(VoiceKeyView),
});
export type VoiceState = typeof VoiceState.Type;

export const VoiceSetKeyInput = Schema.Struct({
  key: Schema.String.check(Schema.isNonEmpty(), Schema.isMaxLength(512)),
  /** What the person speaks: always said, never guessed from the sound. */
  language: VoiceLanguage,
});
export type VoiceSetKeyInput = typeof VoiceSetKeyInput.Type;

export const VoiceSetLanguageInput = Schema.Struct({ language: VoiceLanguage });
export type VoiceSetLanguageInput = typeof VoiceSetLanguageInput.Type;

export const VoiceTranscribeInput = Schema.Struct({
  audio: Schema.String.check(Schema.isNonEmpty(), Schema.isMaxLength(VOICE_TRANSCRIBE_MAX_BASE64)),
  type: VoiceAudioType,
  /** Names likely to be said (services, branches, files, people): they only help the hearing. */
  names: Schema.Array(Schema.String.check(Schema.isMaxLength(VOICE_NAME_MAX_CHARS))).check(
    Schema.isMaxLength(VOICE_NAMES_MAX),
  ),
});
export type VoiceTranscribeInput = typeof VoiceTranscribeInput.Type;

export const VoiceTranscript = Schema.Struct({ text: Schema.String });
export type VoiceTranscript = typeof VoiceTranscript.Type;
