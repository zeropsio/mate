import { VoiceRefusal } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  keyRefusedWords,
  SPOKEN_LANGUAGES,
  spokenLanguageGuess,
  voiceFailureLine,
  voiceRowLine,
} from "./voice.logic";

const key = {
  mine: true,
  hint: "x7Qa",
  addedAt: "2026-12-21T19:00:00.000Z",
  language: "cs",
} as const;

// witness: apps/web/src/zerops/voice/voice.logic.ts | if (code !== "en" && isLanguage(code)) return code; → if (isLanguage(code)) return code;
it("VW-GUESS: a Czech with an English browser stands at Czech, and a language is always chosen", () => {
  expect(spokenLanguageGuess(["en-US", "cs-CZ"])).toBe("cs");
  expect(spokenLanguageGuess(["en-US", "ja"])).toBe("en");
  expect(spokenLanguageGuess([])).toBe("en");
  expect(SPOKEN_LANGUAGES[0]).toEqual({ value: "cs", label: "Čeština" });
});

// witness: apps/web/src/zerops/voice/voice.logic.ts | if (state.key === null) return "Off"; → if (state.key === null) return undefined;
it("VW-ROW: the Mate's row says Off without a key and what the key still needs with one", () => {
  expect(voiceRowLine(null)).toBeUndefined();
  expect(voiceRowLine({ key: null })).toBe("Off");
  expect(voiceRowLine({ key })).toBe("On");
  expect(voiceRowLine({ key: { ...key, mine: false } })).toBe("On another person’s key");
  expect(voiceRowLine({ key: { ...key, refused: "key-refused" } })).toBe("Key refused");
  const { language: _, ...unsaid } = key;
  expect(voiceRowLine({ key: unsaid })).toBe("Choose your language");
});

// witness: apps/web/src/zerops/voice/voice.logic.ts | text: kept → text: !kept
it("VW-FAILURE: every refusal has words and a press, and only a kept recording is said to be kept", () => {
  const at = { mateName: "Nova", kept: false, appSettings: false };
  for (const refusal of VoiceRefusal.literals) {
    expect(keyRefusedWords(refusal, "Nova").text).not.toBe("");
    expect(voiceFailureLine(refusal, at).press).not.toBeNull();
  }
  expect(voiceFailureLine("openai-failed", at).words.text).toBe("The text didn’t come back.");
  expect(voiceFailureLine("openai-failed", { ...at, kept: true }).words.text).toBe(
    "The text didn’t come back. Your recording is kept while you stay here.",
  );
  expect(voiceFailureLine("microphone-blocked", { ...at, appSettings: true }).words.text).toBe(
    "Allow the microphone for Mate in Settings.",
  );
  expect(voiceFailureLine("key-refused", at).press).toBe("settings");
});
