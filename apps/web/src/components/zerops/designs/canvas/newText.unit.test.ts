import { expect, it } from "vite-plus/test";

import { leftEmpty, NEW_TEXT } from "./newText";

// witness: apps/web/src/components/zerops/designs/canvas/newText.ts |   (text.typed.trim() === "" || (!text.wrote && text.typed === text.made)); →   (text.typed.trim() === "" || text.wrote || text.typed === text.made);
it("CNV-NEW-TEXT-STAYS: A new text goes as it is left only when nothing was ever typed in it or all of it was taken out again; breaks: Ana types a headline, rests until it is saved and presses beside it, and her words are gone from the page", () => {
  const made = NEW_TEXT;
  expect(leftEmpty({ made, wrote: false, typed: "Text" })).toBe(true);
  expect(leftEmpty({ made, wrote: true, typed: " " })).toBe(true);
  expect(leftEmpty({ made, wrote: true, typed: "Fresh bread by six" })).toBe(false);
  // Letters typed before its field stood are its first words.
  expect(leftEmpty({ made, wrote: false, typed: "Fresh" })).toBe(false);
  // The very word it was made with, typed by hand.
  expect(leftEmpty({ made, wrote: true, typed: "Text" })).toBe(false);
  // Any other text left empty is its person's to empty.
  expect(leftEmpty({ made: undefined, wrote: true, typed: "" })).toBe(false);
});
