import { expect, it } from "vite-plus/test";

import { wordsOfPicture } from "@t3tools/shared/design/pictures";

import { madeName } from "./designMakes.ts";
import { MADE_WORDS_MOST, madePrompt, madeSaid, promptTooLong, wordsNeeded } from "./madePrompt.ts";

// witness: apps/server/src/zerops/design/madePrompt.ts |   if (words.trim() === "") return act === "change" ? "" : instruction; →   if (words.trim() === "") return "";
it("DG-MADE-ASKS: A picture's act is asked of the provider by its own instruction, the person's words after it, last and whole: a cutout, a wider picture and another take go with no words, a change and a new picture never do, a video's and a new picture's words go as they are; together they fit HQ's 4,000 or are refused in our words before HQ is asked; with no words a make is called by the picture it starts from and what was done; breaks: Remove background asks the provider for nothing and HQ refuses it every time", () => {
  const words = "darker, at dusk";
  const rows: ReadonlyArray<readonly [kind: "picture" | "video", act: string, bare: boolean]> = [
    // kind, act, made with no words
    ["picture", "cutout", true],
    ["picture", "wider", true],
    ["picture", "another", true],
    ["picture", "change", false],
    ["picture", "new", false],
    ["video", "video", false],
  ];
  for (const [kind, act, bare] of rows) {
    const plain = kind === "video" || act === "new";
    expect(wordsNeeded(kind, act), `${act} needs words`).toBe(!bare);
    if (bare) expect(madePrompt(kind, act, "").trim(), `${act} with none`).not.toBe("");
    const asked = madePrompt(kind, act, words);
    if (plain) expect(asked, `${act} as they are`).toBe(words);
    else {
      expect(asked.endsWith(words), `${act}: the words last`).toBe(true);
      expect(asked.length, `${act}: its instruction first`).toBeGreaterThan(words.length + 20);
    }
  }
  // The person's whole 4,000 fit a new picture; after an instruction they are refused here.
  const most = "a".repeat(MADE_WORDS_MOST);
  expect(promptTooLong("picture", "new", most)).toBeNull();
  expect(promptTooLong("picture", "cutout", most)).not.toBeNull();
  expect(promptTooLong("picture", "cutout", words)).toBeNull();
  // Called by their words, else by the picture and the act, never by the instruction.
  expect(madeSaid("cutout", "", "assets/egret.jpg")).toBe("egret cutout");
  expect(madeSaid("wider", "", "assets/a-fern-1a2b3c4d.webp")).toBe("a fern wider");
  expect(madeSaid("another", words, "assets/egret.jpg")).toBe(words);
  // Read without the file's own letters, an id of digits alone too (one in forty).
  for (const id of ["1a2b3c4d-0000-4000-8000-000000000000", "12345678-9012-4345-8678-901234567890"])
    expect(wordsOfPicture(`${madeName("A fern", "picture", id)}.webp`), id).toBe("a fern");
});
