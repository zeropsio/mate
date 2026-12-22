import { describe, expect, it } from "vite-plus/test";

import { spokenNames } from "./spokenNames";

describe("the names a call may say", () => {
  // witness: apps/web/src/zerops/voice/spokenNames.ts | for (const name of first) add(name); → for (const name of first) void name;
  it("VW-NAMES: A call says the names known here, then those the last messages name, each once", () => {
    expect(
      spokenNames({
        first: ["Nova", "plant-shop", undefined, null, "api"],
        messages: [
          "The old one",
          "Look at `src/feeds.ts` and useMateVoice in plant-shop, not the api.",
        ],
      }),
    ).toEqual(["Nova", "plant-shop", "api", "src/feeds.ts", "useMateVoice"]);
  });

  // witness: apps/web/src/zerops/voice/spokenNames.ts | maskSecrets(text) → text
  it("VW-SECRETS: A call sends no credential a message holds, only the names around it", () => {
    const token = `ghp_${"a1B2".repeat(9)}`;
    expect(
      spokenNames({
        first: [],
        messages: [
          `SHOP_API_PASSWORD=plant-Shop_9x in src/feeds.ts, and ${token} for useMateVoice`,
        ],
      }),
    ).toEqual(["SHOP_API_PASSWORD", "src/feeds.ts", "useMateVoice"]);
  });

  // witness: apps/web/src/zerops/voice/spokenNames.ts | REFUSED.test(name) → false
  it("VW-REFUSED: A call says no name OpenAI refuses, and no more names than it takes", () => {
    const many = Array.from({ length: 90 }, (_, index) => `service-${index}`);
    expect(spokenNames({ first: ["a<b", "two\nlines", "x".repeat(81)], messages: [] })).toEqual([]);
    expect(spokenNames({ first: many, messages: [] })).toHaveLength(60);
  });
});
