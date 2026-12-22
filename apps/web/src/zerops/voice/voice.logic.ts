/**
 * Voice's words: the languages a person may say they speak, the voices a Mate may have, its Voice
 * row, and every failure of a key.
 */
import {
  VOICE_SOUND_DEFAULT,
  type VoiceKeyView,
  type VoiceLanguage,
  type VoiceRefusal,
  type VoiceSound,
  type VoiceState,
} from "@t3tools/contracts";

export const OPENAI_KEYS_URL = "https://platform.openai.com/api-keys";
export const OPENAI_BILLING_URL = "https://platform.openai.com/settings/organization/billing";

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

/** The voice the Mate speaks with on this key's calls. */
export const voiceSoundOf = (key: VoiceKeyView): VoiceSound => key.sound ?? VOICE_SOUND_DEFAULT;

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
