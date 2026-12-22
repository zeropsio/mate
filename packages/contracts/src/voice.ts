/**
 * Voice: dictation into the composer and a live voice conversation with a Mate, on the OpenAI key of
 * the person who added it. OpenAI is the ears and the mouth; the Mate's agent stays the only mind.
 * The key never crosses this wire towards a client: a client learns only whether there is one,
 * whose it is to use, and its last characters.
 *
 * @module voice
 */
import * as Schema from "effect/Schema";

/** The longest a recording for dictation may be, as base64 (about 25 minutes at 32 kbit/s, under OpenAI's 25 MB). */
export const VOICE_TRANSCRIBE_MAX_BASE64 = 8_000_000;

/** How long one live call may last before the Mate hangs it up. */
export const VOICE_CALL_MAX_MINUTES = 30;

/** The languages a person may say they speak, as ISO 639-1 codes OpenAI takes as a hint. */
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
  /** A key is added, but by another person: only they use it. */
  "not-yours",
  /** OpenAI does not accept the key. */
  "key-refused",
  /** OpenAI accepts the key but its account has no credit or hit its limit. */
  "no-credit",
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
  /** What its person said they speak; absent while OpenAI works it out from the sound. */
  language: Schema.optionalKey(VoiceLanguage),
  /** OpenAI turned it down after it was added: set again or replaced. */
  refused: Schema.optionalKey(VoiceRefusal),
});
export type VoiceKeyView = typeof VoiceKeyView.Type;

/** Voice on this Mate, for one person. */
export const VoiceState = Schema.Struct({
  key: Schema.NullOr(VoiceKeyView),
  /** A live call is open on this Mate (one at a time). */
  calling: Schema.Boolean,
});
export type VoiceState = typeof VoiceState.Type;

export const VoiceSetKeyInput = Schema.Struct({
  key: Schema.String.check(Schema.isNonEmpty(), Schema.isMaxLength(512)),
  /** What the person speaks; `null` leaves it to OpenAI. */
  language: Schema.NullOr(VoiceLanguage),
});
export type VoiceSetKeyInput = typeof VoiceSetKeyInput.Type;

export const VoiceSetLanguageInput = Schema.Struct({ language: Schema.NullOr(VoiceLanguage) });
export type VoiceSetLanguageInput = typeof VoiceSetLanguageInput.Type;

export const VoiceTranscribeInput = Schema.Struct({
  audio: Schema.String.check(Schema.isNonEmpty(), Schema.isMaxLength(VOICE_TRANSCRIBE_MAX_BASE64)),
  type: VoiceAudioType,
});
export type VoiceTranscribeInput = typeof VoiceTranscribeInput.Type;

export const VoiceTranscript = Schema.Struct({ text: Schema.String });
export type VoiceTranscript = typeof VoiceTranscript.Type;

export const VoiceCallInput = Schema.Struct({
  /** The page's WebRTC offer: the only thing a call takes from the page. */
  sdp: Schema.String.check(Schema.isNonEmpty(), Schema.isMaxLength(64_000)),
});
export type VoiceCallInput = typeof VoiceCallInput.Type;

/** Why a live call ended on the Mate's side. */
export const VoiceCallEndReason = Schema.Literals([
  /** It reached {@link VOICE_CALL_MAX_MINUTES}. */
  "time-limit",
  /** Another of the person's pages started a call. */
  "moved",
  /** The key was removed or replaced. */
  "key-gone",
  /** The person no longer acts in this Mate. */
  "access-gone",
]);
export type VoiceCallEndReason = typeof VoiceCallEndReason.Type;

export const VoiceCallEvent = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("answer"),
    sdp: Schema.String,
    /** When the Mate hangs up at the latest, ISO. */
    endsAt: Schema.String,
  }),
  Schema.Struct({ type: Schema.Literal("ended"), reason: VoiceCallEndReason }),
]);
export type VoiceCallEvent = typeof VoiceCallEvent.Type;
