/**
 * Voice: a call with the Mate, on the OpenAI key of the person who added it. The key never
 * crosses this wire towards a client: a client learns only whether there is one, whose it is to
 * use, and its last characters.
 *
 * @module voice
 */
import * as Schema from "effect/Schema";

import { ZeropsUserId } from "./auth.ts";

/** The most names a call is told of, and the longest one. */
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

/** The voices a Mate may speak with: three a woman's, four a man's. */
export const VoiceSound = Schema.Literals([
  "vesper",
  "marin",
  "coral",
  "sage",
  "cedar",
  "ash",
  "verse",
]);
export type VoiceSound = typeof VoiceSound.Type;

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
  /** OpenAI knows the key, but the key may not use the model voice asks for. */
  "model-refused",
  /** OpenAI accepts the key but its account has no credit or hit its limit. */
  "no-credit",
  /** OpenAI turns requests away for now: too many at once, or it is overloaded. */
  "too-busy",
  /** OpenAI did not answer, or answered with an error of its own. */
  "openai-failed",
  /** The Mate could not keep or read the key. */
  "storage-failed",
  /** The call it would go on with was taken up elsewhere since. */
  "moved",
  /** The call it would go on with has lasted as long as a call may. */
  "longest",
]);
export type VoiceRefusal = typeof VoiceRefusal.Type;

/** Beside `no-credit`: what is spent, by where it is raised at OpenAI. */
export const VoiceLimit = Schema.Literals([
  /** The account's credit. */
  "credit",
  /** The spending limit of the key itself, of its project, or of its organization. */
  "key",
  "project",
  "organization",
  /** The usage OpenAI allows the organization. */
  "assigned",
]);
export type VoiceLimit = typeof VoiceLimit.Type;

export class VoiceError extends Schema.TaggedError<VoiceError>()("VoiceError", {
  refusal: VoiceRefusal,
  /** Absent where OpenAI did not say which, and from a Mate of before it was told. */
  limit: Schema.optionalKey(VoiceLimit),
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
  /** The key's last four characters, to tell it from another; only for who added it. */
  hint: Schema.optionalKey(Schema.String),
  addedAt: Schema.String,
  /** Who added it, where the Mate knows them as a Zerops person. */
  addedBy: Schema.optionalKey(ZeropsUserId),
  /** What its person speaks; absent on a key kept before it was asked for. */
  language: Schema.optionalKey(VoiceLanguage),
  /** The voice the Mate speaks with, picked or not. */
  sound: VoiceSound,
  /** OpenAI turned it down after it was added: set again or replaced. */
  refused: Schema.optionalKey(VoiceRefusal),
  /** Which limit, as in `VoiceError`. */
  limit: Schema.optionalKey(VoiceLimit),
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

/** How a call sounds: the language spoken on it, the Mate's voice, or both. */
export const VoiceSetSpeechInput = Schema.Struct({
  language: Schema.optionalKey(VoiceLanguage),
  sound: Schema.optionalKey(VoiceSound),
});
export type VoiceSetSpeechInput = typeof VoiceSetSpeechInput.Type;

/** The longest offer and answer of a call's connection (SDP). */
export const VOICE_CALL_SDP_MAX_CHARS = 64_000;
/** The longest single thing the page tells a call about the work. */
export const VOICE_CALL_FACT_MAX_CHARS = 1_400;
/** The most of the conversation's last messages a call begins with. */
export const VOICE_CALL_MESSAGES_MAX = 4;

const VoiceName = Schema.String.check(Schema.isMaxLength(VOICE_NAME_MAX_CHARS));
const VoiceFact = Schema.String.check(Schema.isMaxLength(VOICE_CALL_FACT_MAX_CHARS));

/** OpenAI's name of one session, as it goes into a request's path. */
export const VoiceCallId = Schema.String.check(Schema.isPattern(/^[\w-]{1,200}$/));

/**
 * What the page gives a call it begins: its connection's offer, and what stands in the conversation
 * now. The model, what it is told to be and what it may do are the server's alone.
 */
export const VoiceCallOpenInput = Schema.Struct({
  offer: Schema.String.check(Schema.isNonEmpty(), Schema.isMaxLength(VOICE_CALL_SDP_MAX_CHARS)),
  /** The call this one goes on with, its line lost. */
  takesOver: Schema.optionalKey(VoiceCallId),
  mateName: VoiceName,
  /** Absent where the page does not know what the person is called. */
  personName: Schema.optionalKey(VoiceName),
  projectName: Schema.optionalKey(VoiceName),
  /** How the project spells what may be said: services, branches, files, crew. */
  names: Schema.Array(VoiceName).check(Schema.isMaxLength(VOICE_NAMES_MAX)),
  /** What the work does now; absent while nothing runs. */
  work: Schema.optionalKey(VoiceFact),
  /** The last finished answer, from its beginning. */
  lastResult: Schema.optionalKey(VoiceFact),
  /** What waits on the person: a question, a press. */
  waits: Schema.optionalKey(VoiceFact),
  messages: Schema.Array(
    Schema.Struct({ by: Schema.Literals(["person", "mate"]), text: VoiceFact }),
  ).check(Schema.isMaxLength(VOICE_CALL_MESSAGES_MAX)),
});
export type VoiceCallOpenInput = typeof VoiceCallOpenInput.Type;

export const VoiceCallOpened = Schema.Struct({ callId: VoiceCallId, answer: Schema.String });
export type VoiceCallOpened = typeof VoiceCallOpened.Type;

export const VoiceCallWatchInput = Schema.Struct({ callId: VoiceCallId });

const Count = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000_000 }));
const Took = Schema.NullOr(Count);

/**
 * What a page tells of its call as it ends, for the Mate's log: numbers, and the error OpenAI ended
 * it on. Never a word that was said on it.
 */
export const VoiceCallTrace = Schema.Struct({
  why: Schema.String.check(Schema.isPattern(/^[a-z-]{1,40}$/)),
  /** From the press. */
  connectedMs: Took,
  /** It called back a line that was lost: how long after the loss it was on. Absent otherwise. */
  backMs: Schema.optionalKey(Count),
  firstSoundMs: Took,
  /** What OpenAI counted as the length of the call. */
  seconds: Schema.NullOr(Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 }))),
  /** Each order that left, from the person's last word before it. */
  orders: Schema.Array(Schema.Struct({ wordMs: Took, callMs: Took, bubbleMs: Took })).check(
    Schema.isMaxLength(40),
  ),
  handOvers: Count,
  sent: Count,
  /** Orders nobody said in time what became of. */
  unknown: Schema.optionalKey(Count),
  turnedBack: Count,
  alreadySent: Count,
  secondLooks: Count,
  failed: Count,
  /** OpenAI's own word that it takes an order up, called off. */
  takenUp: Count,
  /** News told, and news only known. */
  said: Count,
  known: Count,
  tokensIn: Count,
  tokensCached: Count,
  tokensOut: Count,
  /** The page's link to the Mate's server during the call; absent from a page before it was told. */
  link: Schema.optionalKey(
    Schema.Struct({
      losses: Count,
      /** The tab was hidden as the call ended. */
      hiddenAtEnd: Schema.Boolean,
      /** The last loss: how far into the call, whether the tab was hidden, and how long it took. */
      lostAtMs: Schema.optionalKey(Count),
      lostHidden: Schema.optionalKey(Schema.Boolean),
      /** Null while it was still gone. */
      goneMs: Schema.optionalKey(Took),
    }),
  ),
  error: Schema.optionalKey(
    Schema.Struct({
      code: Schema.String.check(Schema.isMaxLength(100)),
      param: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(200))),
      message: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(400))),
    }),
  ),
});
export type VoiceCallTrace = typeof VoiceCallTrace.Type;

export const VoiceCallEndedInput = Schema.Struct({ callId: VoiceCallId, trace: VoiceCallTrace });
export type VoiceCallEndedInput = typeof VoiceCallEndedInput.Type;

/** Why the Mate's server ended a call. */
export const VoiceCallEnd = Schema.Literals([
  /** The same person began a newer one. */
  "moved",
  /** The key was removed or replaced, or the Mate is another person's now. */
  "key-removed",
  /** It lasted as long as a call may. */
  "longest",
  /** Its page is off it, or never took it up. */
  "left",
]);
export type VoiceCallEnd = typeof VoiceCallEnd.Type;

/** A call as the Mate's server holds it: on, or ended by it and why. */
export const VoiceCallState = Schema.Struct({ ended: Schema.NullOr(VoiceCallEnd) });
export type VoiceCallState = typeof VoiceCallState.Type;
