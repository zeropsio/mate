import { VoiceLimit, VoiceRefusal, VoiceSound } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { endingLine } from "./call/call.logic";
import { endingOf } from "./call/callEngine";
import {
  keyRefusedWords,
  SPOKEN_LANGUAGES,
  spokenLanguageGuess,
  VOICE_SOUNDS,
  voiceRowLine,
} from "./voice.logic";

const key = {
  mine: true,
  hint: "x7Qa",
  addedAt: "2026-12-21T19:00:00.000Z",
  language: "cs",
  sound: "vesper",
} as const;

// witness: apps/web/src/zerops/voice/voice.logic.ts | if (code !== "en" && isLanguage(code)) return code; → if (isLanguage(code)) return code;
it("VW-GUESS: a Czech with an English browser stands at Czech, and a language is always chosen", () => {
  expect(spokenLanguageGuess(["en-US", "cs-CZ"])).toBe("cs");
  expect(spokenLanguageGuess(["en-US", "ja"])).toBe("en");
  expect(spokenLanguageGuess([])).toBe("en");
  expect(SPOKEN_LANGUAGES[0]).toEqual({ value: "cs", label: "Čeština" });
});

// witness: apps/web/src/zerops/voice/voice.logic.ts | if (state.key === null) return `Off · Talk with ${mateName} instead of typing`; → if (state.key === null) return undefined;
it("VW-ROW: the Mate's row says Off and what it is for without a key and what the key still needs with one", () => {
  const line = (state: Parameters<typeof voiceRowLine>[0]) => voiceRowLine(state, "Nova");
  expect(line(null)).toBeUndefined();
  expect(line({ key: null })).toBe("Off · Talk with Nova instead of typing");
  expect(line({ key })).toBe("On");
  expect(line({ key: { ...key, mine: false } })).toBe("On another person’s key");
  expect(line({ key: { ...key, refused: "key-refused" } })).toBe("Key refused");
  expect(line({ key: { ...key, refused: "no-credit", limit: "key" } })).toBe(
    "OpenAI limit reached",
  );
  expect(line({ key: { ...key, refused: "no-credit", limit: "credit" } })).toBe(
    "OpenAI credit ran out",
  );
  expect(line({ key: { ...key, mine: false, refused: "no-credit" } })).toBe(
    "OpenAI credit or limit spent",
  );
  const { language: _, ...unsaid } = key;
  expect(line({ key: unsaid })).toBe("Choose your language");
});

// witness: apps/web/src/zerops/voice/voice.logic.ts | isSound(value) ? [{ value, label }] : [] → []
it("VW-FAILURE: every refusal of a key has words, and every voice can be chosen", () => {
  for (const refusal of VoiceRefusal.literals)
    expect(keyRefusedWords({ refusal }, "Nova").text).not.toBe("");
  expect(VOICE_SOUNDS.map(({ value }) => value)).toEqual([...VoiceSound.literals]);
});

// witness: apps/web/src/zerops/voice/voice.logic.ts | text: "Your OpenAI key reached its spending limit. ", → text: "Your OpenAI credit has run out. ",
it("VW-SPENT: a spent limit is said alike beside the key and at a call's end, each its own sentence with the page where it is raised, never as a busy OpenAI", () => {
  const said = [undefined, ...VoiceLimit.literals].map((limit) => {
    const refused = { refusal: "no-credit" as const, ...(limit === undefined ? {} : { limit }) };
    const words = keyRefusedWords(refused, "Nova");
    expect(endingLine(endingOf(refused), { mateName: "Nova" })?.words).toEqual(words);
    expect(words.link?.href).toContain("https://platform.openai.com/");
    expect(words.text).not.toContain("busy");
    return words.text;
  });
  expect(new Set(said).size).toBe(said.length);
  expect(keyRefusedWords({ refusal: "no-credit", limit: "key" }, "Nova")).toEqual({
    text: "Your OpenAI key reached its spending limit. ",
    link: { label: "Raise it ↗", href: "https://platform.openai.com/api-keys" },
  });
});
