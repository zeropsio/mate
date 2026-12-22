import { describe, expect, it } from "vite-plus/test";

import { dictationNames } from "./dictationNames";

describe("the names a dictation may say", () => {
  // witness: apps/web/src/zerops/voice/dictationNames.ts | for (const name of first) add(name); → (removed)
  it("VW-NAMES: A dictation says the names known here, then those the last messages name, each once", () => {
    expect(
      dictationNames({
        first: ["Nova", "plant-shop", undefined, null, "api"],
        messages: [
          "The old one",
          "Look at `src/feeds.ts` and useMateVoice in plant-shop, not the api.",
        ],
      }),
    ).toEqual(["Nova", "plant-shop", "api", "src/feeds.ts", "useMateVoice"]);
  });

  // witness: apps/web/src/zerops/voice/dictationNames.ts | maskSecrets(text) → text
  it("VW-SECRETS: A dictation sends no credential a message holds, only the names around it", () => {
    const token = `ghp_${"a1B2".repeat(9)}`;
    expect(
      dictationNames({
        first: [],
        messages: [
          `SHOP_API_PASSWORD=plant-Shop_9x in src/feeds.ts, and ${token} for useMateVoice`,
        ],
      }),
    ).toEqual(["SHOP_API_PASSWORD", "src/feeds.ts", "useMateVoice"]);
  });

  // witness: apps/web/src/zerops/voice/dictationNames.ts | REFUSED.test(name) → false
  it("VW-REFUSED: A dictation says no name OpenAI refuses, and no more names than it takes", () => {
    const many = Array.from({ length: 90 }, (_, index) => `service-${index}`);
    expect(dictationNames({ first: ["a<b", "two\nlines", "x".repeat(81)], messages: [] })).toEqual(
      [],
    );
    expect(dictationNames({ first: many, messages: [] })).toHaveLength(60);
  });
});
