/**
 * Voice's words: the languages a person may say they speak, the voices a Mate may have, its Voice
 * row, and every failure of a key.
 */
import type {
  VoiceError,
  VoiceLanguage,
  VoiceLimit,
  VoiceSound,
  VoiceState,
} from "@t3tools/contracts";

export const OPENAI_KEYS_URL = "https://platform.openai.com/api-keys";
const OPENAI_BILLING_URL = "https://platform.openai.com/settings/organization/billing";
const OPENAI_LIMITS_URL = "https://platform.openai.com/settings/organization/limits";
const OPENAI_SETTINGS_URL = "https://platform.openai.com/settings/";

/** A language a person may say they speak. */
export type SpokenLanguage = VoiceLanguage;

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

const VOICE_SOUND_NAMES: Record<VoiceSound, string> = {
  vesper: "Vesper",
  marin: "Marin",
  coral: "Coral",
  sage: "Sage",
  cedar: "Cedar",
  ash: "Ash",
  verse: "Verse",
};

const isSound = (value: string): value is VoiceSound => Object.hasOwn(VOICE_SOUND_NAMES, value);

/** The voices a Mate may speak with, by the names OpenAI gives them. */
export const VOICE_SOUNDS = Object.entries(VOICE_SOUND_NAMES).flatMap(([value, label]) =>
  isSound(value) ? [{ value, label }] : [],
);

const spentRow = (limit: VoiceLimit | undefined): string => {
  if (limit === undefined) return "OpenAI credit or limit spent";
  return limit === "credit" ? "OpenAI credit ran out" : "OpenAI limit reached";
};

/** The Voice row's line on the Mate's page. */
export function voiceRowLine(state: VoiceState | null, mateName: string): string | undefined {
  if (state === null) return undefined;
  if (state.key === null) return `Off · Talk with ${mateName} instead of typing`;
  if (state.key.refused === "no-credit") return spentRow(state.key.limit);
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

/** What of the key's account is spent, with the page of OpenAI's where it is raised. */
export function voiceSpentWords(limit: VoiceLimit | undefined): VoiceWords {
  switch (limit) {
    case "credit":
      return {
        text: "Your OpenAI credit has run out. ",
        link: { label: "Add more ↗", href: OPENAI_BILLING_URL },
      };
    case "key":
      return {
        text: "Your OpenAI key reached its spending limit. ",
        link: { label: "Raise it ↗", href: OPENAI_KEYS_URL },
      };
    case "project":
      return {
        text: "Your key’s OpenAI project reached its spending limit. ",
        link: { label: "Raise it in the project’s limits ↗", href: OPENAI_SETTINGS_URL },
      };
    case "organization":
      return {
        text: "Your OpenAI organization reached its spending limit. ",
        link: { label: "Raise it ↗", href: OPENAI_LIMITS_URL },
      };
    case "assigned":
      return {
        text: "Your OpenAI organization reached the limit OpenAI gives it. ",
        link: { label: "Ask for more ↗", href: OPENAI_LIMITS_URL },
      };
    case undefined:
      return {
        text: "Your OpenAI credit has run out or a spending limit was reached. ",
        link: { label: "Check it ↗", href: OPENAI_BILLING_URL },
      };
  }
}

export interface VoiceRefused {
  readonly refusal: VoiceError["refusal"];
  readonly limit?: VoiceLimit | undefined;
}

/** Why a key was not kept, said under its field. */
export function keyRefusedWords({ refusal, limit }: VoiceRefused, mateName: string): VoiceWords {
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
      return voiceSpentWords(limit);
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
export const keptKeyRefusedWords = (refused: VoiceRefused, mateName: string): VoiceWords =>
  refused.refusal === "key-refused"
    ? { text: "OpenAI no longer takes this key. Replace it." }
    : keyRefusedWords(refused, mateName);
