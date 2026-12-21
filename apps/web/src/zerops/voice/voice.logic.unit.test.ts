import { describe, expect, it } from "vite-plus/test";

import { firstSpokenPart } from "./voice.logic";

describe("firstSpokenPart", () => {
  // witness: apps/web/src/zerops/voice/voice.logic.ts | if (end === -1 && !complete) return undefined; → if (false) return undefined;
  it("VW-WHOLE: waits while the first paragraph may still grow, and reads it once a second one begins or the answer is complete", () => {
    expect(firstSpokenPart("Dobře, podívám se na to", false)).toBeUndefined();
    expect(firstSpokenPart("Dobře, podívám se na to.\n\nNejdřív", false)).toBe(
      "Dobře, podívám se na to.",
    );
    expect(firstSpokenPart("Hotovo.", true)).toBe("Hotovo.");
  });

  // witness: apps/web/src/zerops/voice/voice.logic.ts | .replace(/`([^`]*)`/g, "$1") → .replace(/^$/g, "")
  it("VW-WORDS: reads Markdown as its words, and never reads a paragraph of code or a list", () => {
    expect(
      firstSpokenPart("I fixed **the build** in `app.ts`, see [the change](https://x.y).", true),
    ).toBe("I fixed the build in app.ts, see the change.");
    expect(firstSpokenPart("```ts\nconst a = 1\n```", true)).toBeUndefined();
    expect(firstSpokenPart("- one\n- two", true)).toBeUndefined();
  });

  // witness: apps/web/src/zerops/voice/voice.logic.ts | if (words.length <= SPOKEN_LIMIT) return words; → return words;
  it("VW-SHORT: a long paragraph is read to its last whole sentence within the limit", () => {
    const sentence = "This sentence is about forty characters. ";
    const spoken = firstSpokenPart(sentence.repeat(20), true)!;
    expect(spoken.length).toBeLessThanOrEqual(420);
    expect(spoken.endsWith("characters.")).toBe(true);
  });
});
