import { VoiceRefusal, VoiceSound } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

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
  const { language: _, ...unsaid } = key;
  expect(line({ key: unsaid })).toBe("Choose your language");
});

// witness: apps/web/src/zerops/voice/voice.logic.ts | isSound(value) ? [{ value, label }] : [] → []
it("VW-FAILURE: every refusal of a key has words, and every voice can be chosen", () => {
  for (const refusal of VoiceRefusal.literals)
    expect(keyRefusedWords(refusal, "Nova").text).not.toBe("");
  expect(VOICE_SOUNDS.map(({ value }) => value)).toEqual([...VoiceSound.literals]);
});
