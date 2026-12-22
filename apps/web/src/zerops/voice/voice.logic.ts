/**
 * Voice's words: the languages a person may say they speak, the Mate's Voice row, and every failure
 * of a key or a dictation with the one press that helps.
 */
import type { VoiceInputFailureCode, VoiceInputState } from "@t3tools/client-runtime/voice-input";
import type { VoiceLanguage, VoiceRefusal, VoiceState } from "@t3tools/contracts";

export const OPENAI_KEYS_URL = "https://platform.openai.com/api-keys";
export const OPENAI_BILLING_URL = "https://platform.openai.com/settings/organization/billing";

/** A language a person may say they speak. */
export type SpokenLanguage = VoiceLanguage;
/** Where a dictation stands. */
export type DictationPhase = VoiceInputState["phase"];

/** What a person may say they speak, each in its own words. */
const VOICE_LANGUAGE_NAMES: Record<VoiceLanguage, string> = {
  cs: "Čeština",
  sk: "Slovenčina",
  en: "English",
  de: "Deutsch",
  pl: "Polski",
  uk: "Українська",
  hu: "Magyar",
  fr: "Français",
  es: "Español",
  it: "Italiano",
  pt: "Português",
  nl: "Nederlands",
  sv: "Svenska",
  ro: "Română",
};

const isLanguage = (value: string): value is VoiceLanguage =>
  Object.hasOwn(VOICE_LANGUAGE_NAMES, value);

/** The choices of what a person speaks. */
export const SPOKEN_LANGUAGES = Object.entries(VOICE_LANGUAGE_NAMES).flatMap(([value, label]) =>
  isLanguage(value) ? [{ value, label }] : [],
);

/**
 * What the browser's languages say its person speaks, to stand chosen beside the key: the first
 * that is not English, since many people keep an English browser, else English.
 */
export function spokenLanguageGuess(browser: ReadonlyArray<string>): VoiceLanguage {
  for (const tag of browser) {
    const code = tag.toLowerCase().split("-")[0] ?? "";
    if (code !== "en" && isLanguage(code)) return code;
  }
  return "en";
}

/** The Voice row's line on the Mate's page. */
export function voiceRowLine(state: VoiceState | null): string | undefined {
  if (state === null) return undefined;
  if (state.key === null) return "Off";
  if (state.key.refused !== undefined) return "Key refused";
  if (!state.key.mine) return "On another person’s key";
  return state.key.language === undefined ? "Choose your language" : "On";
}

/** A sentence that may hold one link. */
export interface VoiceWords {
  readonly text: string;
  readonly link?: { readonly label: string; readonly href: string };
  readonly rest?: string;
}

/** Why a key was not kept, said under its field. */
export function keyRefusedWords(refusal: VoiceRefusal, mateName: string): VoiceWords {
  switch (refusal) {
    case "key-refused":
      return { text: "OpenAI refused this key. Check that you copied all of it." };
    case "model-refused":
      return {
        text: "This key may not use the voice model. Allow it at ",
        link: { label: "OpenAI ↗", href: OPENAI_KEYS_URL },
        rest: ", or use another key.",
      };
    case "no-credit":
      return {
        text: "This key’s OpenAI account has no credit. ",
        link: { label: "Add some ↗", href: OPENAI_BILLING_URL },
      };
    case "too-busy":
      return { text: "OpenAI is too busy to check the key right now." };
    case "storage-failed":
      return { text: `The key could not be saved on ${mateName}’s computer.` };
    case "not-yours":
      return { text: `Only ${mateName}’s owner can add a key.` };
    default:
      return { text: "OpenAI did not answer, so the key was not saved." };
  }
}

/** Why a kept key stopped working, said beside it. */
export const keptKeyRefusedWords = (refusal: VoiceRefusal, mateName: string): VoiceWords =>
  refusal === "key-refused"
    ? { text: "OpenAI no longer takes this key. Replace it." }
    : keyRefusedWords(refusal, mateName);

export interface VoiceFailure {
  readonly words: VoiceWords;
  /** The one press that helps; none where only the browser's own settings do. */
  readonly press: "again" | "settings" | null;
}

/**
 * Why a dictation gave no text, said over the message box. `kept` is a recording that trying again
 * sends once more; `appSettings` a phone or app whose own settings hold the microphone.
 */
export function voiceFailureLine(
  code: VoiceInputFailureCode,
  {
    mateName,
    kept,
    appSettings,
  }: { readonly mateName: string; readonly kept: boolean; readonly appSettings: boolean },
): VoiceFailure {
  switch (code) {
    case "microphone-blocked":
      return {
        words: {
          text: appSettings
            ? "Allow the microphone for Mate in Settings."
            : "Allow the microphone for this page in your browser.",
        },
        press: "again",
      };
    case "microphone-failed":
      return { words: { text: "No microphone could be used." }, press: "again" };
    case "key-refused":
      return { words: { text: "OpenAI refused your key." }, press: "settings" };
    case "model-refused":
      return {
        words: { text: "Your key may not use OpenAI’s voice model." },
        press: "settings",
      };
    case "no-credit":
      return {
        words: {
          text: "Your OpenAI credit has run out. ",
          link: { label: "Add more ↗", href: OPENAI_BILLING_URL },
        },
        press: "again",
      };
    case "too-busy":
      return { words: { text: "OpenAI is too busy right now." }, press: "again" };
    case "unreachable":
      return { words: { text: `${mateName} can’t be reached right now.` }, press: "again" };
    case "no-key":
      return { words: { text: "The key was removed." }, press: "settings" };
    case "not-yours":
      return {
        words: { text: `Only ${mateName}’s owner can dictate here now.` },
        press: "settings",
      };
    case "no-language":
      return { words: { text: "Choose the language you speak first." }, press: "settings" };
    case "nothing-heard":
      return {
        words: { text: "Nothing was heard. Is the right microphone on?" },
        press: "again",
      };
    case "language-unclear":
      return { words: { text: "That wasn’t clear enough to write down." }, press: "again" };
    case "openai-failed":
    case "storage-failed":
      return {
        words: {
          text: kept
            ? "The text didn’t come back. Your recording is kept while you stay here."
            : "The text didn’t come back.",
        },
        press: "again",
      };
  }
}
