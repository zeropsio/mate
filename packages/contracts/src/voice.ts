/**
 * Voice: a call with the Mate. HQ keeps the OpenAI keys and makes every request that needs one
 * (mate-hq `spec/voice.md`; its shapes are `@t3tools/shared/hqVoice`). The Mate gives its person's
 * page what the call is told to be, and never sees a key.
 *
 * @module voice
 */
import * as Schema from "effect/Schema";

/** The most names a call is told of, and the longest one. */
export const VOICE_NAMES_MAX = 60;
export const VOICE_NAME_MAX_CHARS = 80;

/**
 * A page of the side panel by the word a call asks for it with. The web's list of pages says which
 * page each is (`rightPanelKinds.ts`), and the Mate's call words what each opens (`callWords.ts`).
 */
export const VoicePageWord = Schema.Literals([
  "code",
  "files",
  "data",
  "vault",
  "services",
  "design",
  "tools",
  "helpers",
  "crew",
  "computers",
  "persona",
  "projects",
]);
export type VoicePageWord = typeof VoicePageWord.Type;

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

/** The voice of a Mate whose person picked none (`ServerSettings.voiceSound`). */
export const DEFAULT_VOICE_SOUND: VoiceSound = "vesper";

/** Why voice did not do what was asked, as HQ answers it and the person can act on it. */
export const VoiceRefusal = Schema.Literals([
  /** Neither the person nor their organization has a key. */
  "no-key",
  /** The Mate is another person's: only its owner calls it. */
  "not-yours",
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
  /** The call it would go on with was taken up elsewhere since. */
  "moved",
  /** The call it would go on with has lasted as long as a call may. */
  "longest",
  /** The key the call began on was removed or replaced. */
  "key-removed",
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

/** The longest single thing the page tells a call about the work. */
export const VOICE_CALL_FACT_MAX_CHARS = 1_400;
/** The most of the conversation's last messages a call begins with. */
export const VOICE_CALL_MESSAGES_MAX = 4;

const VoiceName = Schema.String.check(Schema.isMaxLength(VOICE_NAME_MAX_CHARS));
const VoiceFact = Schema.String.check(Schema.isMaxLength(VOICE_CALL_FACT_MAX_CHARS));

/**
 * What the page tells of the conversation as it begins a call, and the language its person speaks.
 * The model, what the call is told to be and what it may do are the Mate's alone.
 */
export const VoiceCallSessionInput = Schema.Struct({
  language: VoiceLanguage,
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
  /** The page can show a version or a page of its panel beside the conversation (`show`). */
  shows: Schema.optionalKey(Schema.Boolean),
  /** The page tells the voice what stands around the call, as it changes. */
  pictures: Schema.optionalKey(Schema.Boolean),
});
export type VoiceCallSessionInput = typeof VoiceCallSessionInput.Type;

/** OpenAI's session as JSON text: the page passes it to HQ, and HQ to OpenAI, untouched. */
export const VoiceCallSession = Schema.Struct({ session: Schema.String });
export type VoiceCallSession = typeof VoiceCallSession.Type;

const Count = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000_000 }));
const Took = Schema.NullOr(Count);
const SightWord = Schema.String.check(Schema.isPattern(/^[\w .()-]{0,40}$/));

/**
 * What a page tells of its call as it ends, for HQ's log: numbers, and the error OpenAI ended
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
  /** Only from a browser that tries showing the call a window: how that went. */
  sight: Schema.optionalKey(
    Schema.Struct({
      /** OpenAI took the picture into the call. */
      taken: Schema.Boolean,
      shares: Count,
      seconds: Count,
      frames: Count,
      width: Count,
      height: Count,
      /** Presses of Share, how the last one ended, and the browser's name for what stopped it. */
      presses: Schema.optionalKey(Count),
      outcome: Schema.optionalKey(
        Schema.Literals(["asked", "unanswered", "shown", "closed", "refused", "unable", "unseen"]),
      ),
      /** How long the browser's last question stood, until its answer or the end of the call. */
      askedSeconds: Schema.optionalKey(Count),
      error: Schema.optionalKey(SightWord),
      browser: Schema.optionalKey(SightWord),
      /** What the browser says of the picture it sent, or did not. */
      codec: Schema.optionalKey(SightWord),
      encoder: Schema.optionalKey(SightWord),
      limit: Schema.optionalKey(SightWord),
      keyFrames: Schema.optionalKey(Count),
      bytes: Schema.optionalKey(Count),
      asksAgain: Schema.optionalKey(Count),
      sourceFrames: Schema.optionalKey(Count),
      sourceWidth: Schema.optionalKey(Count),
      sourceHeight: Schema.optionalKey(Count),
      /** How full the voice's memory was at most. */
      contextPercent: Count,
      /** Lines the Mate began into the person's silence while a window was shared. */
      intoSilence: Count,
      /** From their last word to the voice; `head`: it asked the head behind it first. */
      answers: Schema.Array(Schema.Struct({ ms: Count, head: Schema.Boolean })).check(
        Schema.isMaxLength(12),
      ),
      /** The last hand-overs; `saw`: a window was shared, `ms`: until the head was through. */
      heads: Schema.Array(Schema.Struct({ saw: Schema.Boolean, ms: Took, tokensIn: Count })).check(
        Schema.isMaxLength(12),
      ),
    }),
  ),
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
  /** What came of each hand-over that sent nothing; what none came to stands in no count. */
  notSent: Schema.optionalKey(
    Schema.Struct({
      /** The head let it be. */
      nothing: Schema.optionalKey(Count),
      /** It gave a sentence to say instead. */
      said: Schema.optionalKey(Count),
      /** It asked how the work stands. */
      looked: Schema.optionalKey(Count),
      /** It asked for a page or a version beside the conversation. */
      shown: Schema.optionalKey(Count),
      /** Its order was held back, and none left. */
      held: Schema.optionalKey(Count),
      answered: Schema.optionalKey(Count),
      stopped: Schema.optionalKey(Count),
      hungUp: Schema.optionalKey(Count),
      failed: Schema.optionalKey(Count),
      /** Not answered by the call's end. */
      open: Schema.optionalKey(Count),
    }),
  ),
  /** Orders they took back: on their way out, or by a Stop right after they left. */
  takenBack: Schema.optionalKey(Count),
  /** Orders that left on words said right after another order left. */
  askedAgain: Schema.optionalKey(Count),
  /** Texts for the voice OpenAI refused: what each told of and its characters; `again`: shorter too. */
  refused: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        kind: Schema.String.check(Schema.isPattern(/^[a-z-]{1,40}$/)),
        length: Count,
        again: Schema.optionalKey(Schema.Boolean),
      }),
    ).check(Schema.isMaxLength(10)),
  ),
  /** While neither voice was heard: all of it, and the longest at once. */
  silentSeconds: Schema.optionalKey(Count),
  longestSilentSeconds: Schema.optionalKey(Count),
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
