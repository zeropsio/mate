/**
 * Voice's words: the languages a person may say they speak, the voices a Mate may have, and every
 * failure of a key. A key is the person's own or their organization's, so none of them says whose.
 */
import type { VoiceLanguage, VoiceLimit, VoiceRefusal, VoiceSound } from "@t3tools/contracts";
import type { HqMediaTrouble } from "@t3tools/shared/hqMediaKeys";

export const OPENAI_KEYS_URL = "https://platform.openai.com/api-keys";
export const OPENAI_BILLING_URL = "https://platform.openai.com/settings/organization/billing";
export const OPENAI_LIMITS_URL = "https://platform.openai.com/settings/organization/limits";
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

/** A sentence that may hold one link. */
export interface VoiceWords {
  readonly text: string;
  readonly link?: { readonly label: string; readonly href: string };
  readonly rest?: string;
}

/** A limit of OpenAI's that is spent: said under the key's field, of a kept key, and mended where. */
const SPENT: Record<
  VoiceLimit | "unsaid",
  {
    readonly text: string;
    readonly of: (whose: string) => string;
    readonly does: string;
    readonly href: string;
  }
> = {
  credit: {
    text: "The key’s OpenAI credit has run out. ",
    of: (whose) => `${whose} has run out of OpenAI credit.`,
    does: "Add more",
    href: OPENAI_BILLING_URL,
  },
  key: {
    text: "The key reached its spending limit at OpenAI. ",
    of: (whose) => `${whose} reached its monthly limit at OpenAI.`,
    does: "Raise it",
    href: OPENAI_KEYS_URL,
  },
  project: {
    text: "The key’s OpenAI project reached its spending limit. ",
    of: (whose) => `${whose} reached its project’s monthly limit at OpenAI.`,
    does: "Raise it",
    href: OPENAI_SETTINGS_URL,
  },
  organization: {
    text: "The key’s OpenAI organization reached its spending limit. ",
    of: (whose) => `${whose} reached the spending limit of its OpenAI organization.`,
    does: "Raise it",
    href: OPENAI_LIMITS_URL,
  },
  assigned: {
    text: "The key’s OpenAI organization reached the limit OpenAI gives it. ",
    of: (whose) => `${whose} reached the limit OpenAI gives its organization.`,
    does: "Ask for more",
    href: OPENAI_LIMITS_URL,
  },
  unsaid: {
    text: "The key’s OpenAI credit or limit is spent. ",
    of: (whose) => `${whose} has no OpenAI credit or limit left.`,
    does: "Check it",
    href: OPENAI_BILLING_URL,
  },
};

/** What of the key's account is spent, with the page of OpenAI's where it is raised. */
export function voiceSpentWords(limit: VoiceLimit | undefined): VoiceWords {
  const { text, does, href } = SPENT[limit ?? "unsaid"];
  return { text, link: { label: `${does} ↗`, href } };
}

/** What OpenAI last refused a kept key for (mate-hq `spec/voice.md`). */
export type VoiceTrouble = HqMediaTrouble;

/** What the key's owner does at OpenAI and where; `null` where only another key helps. */
export function voiceMend({
  reason,
  limit,
}: VoiceTrouble): { readonly does: string; readonly href: string } | null {
  if (reason === "model-refused") return { does: "Allow it", href: OPENAI_KEYS_URL };
  return reason === "no-credit" ? SPENT[limit ?? "unsaid"] : null;
}

/**
 * HQ's check has the key write down a second of silence: that ends a spent limit, but says nothing
 * of the voice model, whose refusal only a call ends.
 */
export const checkEnds = (trouble: VoiceTrouble | undefined): boolean =>
  trouble?.reason === "no-credit";

/** What is wrong with a kept key, whose it is said as "your key" or "Acme's key". */
export function keyTroubleWords(whose: string, { reason, limit }: VoiceTrouble): string {
  const subject = `${whose.charAt(0).toUpperCase()}${whose.slice(1)}`;
  if (reason === "model-refused") return `${subject} may not use OpenAI’s voice model.`;
  return reason === "no-credit" ? SPENT[limit ?? "unsaid"].of(subject) : `OpenAI refused ${whose}.`;
}

/**
 * Trying a key takes seconds: once it is kept, the call begins only where the card it was typed in
 * still stands.
 */
export async function keptThenCall(
  save: Promise<VoiceWords | null>,
  stands: () => boolean,
  call: () => void,
): Promise<VoiceWords | null> {
  const refused = await save;
  if (refused === null && stands()) call();
  return refused;
}

export interface VoiceRefused {
  readonly refusal: VoiceRefusal;
  readonly limit?: VoiceLimit | undefined;
}

/** Why a key was not kept, said under its field. */
export function keyRefusedWords({ refusal, limit }: VoiceRefused): VoiceWords {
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
    default:
      return { text: "OpenAI did not answer, so the key was not saved." };
  }
}
