import { VoiceLimit, VoiceRefusal, VoiceSound } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { endingLine } from "./call/call.logic";
import { endingOf } from "./call/callEngine";
import {
  checkEnds,
  keptThenCall,
  keyRefusedWords,
  keyTroubleWords,
  voiceMend,
  type VoiceWords,
  SPOKEN_LANGUAGES,
  spokenLanguageGuess,
  VOICE_SOUNDS,
} from "./voice.logic";

// witness: apps/web/src/zerops/voice/voice.logic.ts | if (code !== "en" && isLanguage(code)) return code; → if (isLanguage(code)) return code;
it("VW-GUESS: a Czech with an English browser stands at Czech, and a language is always chosen", () => {
  expect(spokenLanguageGuess(["en-US", "cs-CZ"])).toBe("cs");
  expect(spokenLanguageGuess(["en-US", "ja"])).toBe("en");
  expect(spokenLanguageGuess([])).toBe("en");
  expect(SPOKEN_LANGUAGES[0]).toEqual({ value: "cs", label: "Čeština" });
});

// witness: apps/web/src/zerops/voice/voice.logic.ts | isSound(value) ? [{ value, label }] : [] → []
it("VW-FAILURE: every refusal of a key has words, and every voice can be chosen", () => {
  for (const refusal of VoiceRefusal.literals)
    expect(keyRefusedWords({ refusal }).text).not.toBe("");
  expect(VOICE_SOUNDS.map(({ value }) => value)).toEqual([...VoiceSound.literals]);
});

// witness: apps/web/src/zerops/voice/voice.logic.ts | text: "The key reached its spending limit at OpenAI. ", → text: "The key’s OpenAI credit has run out. ",
it("VW-SPENT: a spent limit is said alike beside the key and at a call's end, each its own sentence with the page where it is raised, never as a busy OpenAI", () => {
  const said = [undefined, ...VoiceLimit.literals].map((limit) => {
    const refused = { refusal: "no-credit" as const, ...(limit === undefined ? {} : { limit }) };
    const words = keyRefusedWords(refused);
    expect(endingLine(endingOf(refused), { mateName: "Nova" })?.words).toEqual(words);
    expect(words.link?.href).toContain("https://platform.openai.com/");
    expect(words.text).not.toContain("busy");
    return words.text;
  });
  expect(new Set(said).size).toBe(said.length);
  expect(keyRefusedWords({ refusal: "no-credit", limit: "key" })).toEqual({
    text: "The key reached its spending limit at OpenAI. ",
    link: { label: "Raise it ↗", href: "https://platform.openai.com/api-keys" },
  });
});

// witness: apps/web/src/zerops/voice/voice.logic.ts | return reason === "no-credit" ? SPENT[limit ?? "unsaid"] : null; → return reason === "no-credit" ? SPENT.organization : null;
it("VW-MEND: a kept key in trouble says what OpenAI refused it for and leads to the page that mends just that, and a refused one only to another key", () => {
  const spent = (limit?: "credit" | "key") =>
    ({ reason: "no-credit", ...(limit === undefined ? {} : { limit }) }) as const;
  expect(voiceMend(spent("credit"))).toMatchObject({
    does: "Add more",
    href: "https://platform.openai.com/settings/organization/billing",
  });
  expect(voiceMend(spent("key"))).toMatchObject({
    does: "Raise it",
    href: "https://platform.openai.com/api-keys",
  });
  expect(voiceMend(spent())?.does).toBe("Check it");
  expect(voiceMend({ reason: "model-refused" })?.does).toBe("Allow it");
  expect(voiceMend({ reason: "key-refused" })).toBeNull();
  expect(checkEnds(spent("credit"))).toBe(true);
  expect(checkEnds({ reason: "model-refused" })).toBe(false);
  expect(keyTroubleWords("your key", spent("credit"))).toBe(
    "Your key has run out of OpenAI credit.",
  );
  expect(keyTroubleWords("Acme’s key", { reason: "model-refused" })).toBe(
    "Acme’s key may not use OpenAI’s voice model.",
  );
});

// witness: apps/web/src/zerops/voice/voice.logic.ts | if (refused === null && stands()) call(); → if (refused === null) call();
it("VW-KEPTCALL: a key kept after its card was left begins no call, and a refused one never does", async () => {
  const calls: string[] = [];
  const tried = async (words: VoiceWords | null, leaves: boolean, name: string) => {
    let stands = true;
    const { promise, resolve } = Promise.withResolvers<VoiceWords | null>();
    const saved = keptThenCall(
      promise,
      () => stands,
      () => calls.push(name),
    );
    if (leaves) stands = false;
    resolve(words);
    return saved;
  };
  expect(await tried(null, true, "left")).toBeNull();
  expect(await tried({ text: "no" }, false, "refused")).toEqual({ text: "no" });
  expect(await tried(null, false, "stayed")).toBeNull();
  expect(calls).toEqual(["stayed"]);
});
