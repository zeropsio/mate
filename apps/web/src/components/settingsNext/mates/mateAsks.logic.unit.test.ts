import { describe, expect, it } from "vite-plus/test";

import { mateAsksWords } from "./mateAsks.logic";

describe("mateAsksWords", () => {
  // witness: apps/web/src/components/settingsNext/mates/mateAsks.logic.ts | note: mine ? null : → note: mine ? "" :
  it("SNM-ASKSMINE: its owner reads two choices to pick and no note", () => {
    const words = mateAsksWords("Kei", "Billing API", true);
    expect(words.title).toBe("Who can ask Kei");
    expect(words.choices.map((choice) => choice.label)).toEqual([
      "People with access",
      "Only my Mates",
    ]);
    expect(words.choices[0]?.effect).toContain("can open Billing API");
    expect(words.note).toBeNull();
  });

  // witness: apps/web/src/components/settingsNext/mates/mateAsks.logic.ts | label: mine ? "Only my Mates" : "Only its owner's Mates", → label: "Only my Mates",
  it("SNM-ASKSOTHERS: another reader is told whose choice it is, never 'my'", () => {
    const words = mateAsksWords("Kei", undefined, false);
    expect(words.choices[1]?.label).toBe("Only its owner's Mates");
    expect(words.line).toContain("can open Kei's project");
    expect(words.note).toBe("Only Kei's owner changes this.");
  });
});
