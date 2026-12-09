import { expect, it } from "vite-plus/test";
import { composerFoldsOnBlur } from "./composerFold.logic";

// witness: apps/web/src/components/chat/composerFold.logic.ts | !at.opening && !at.picking → !at.opening
it("CS39: A phone's composer stays open while its file picker is open, though the picker took focus from it, and folds on a blur once the picker closed; breaks: on an iPhone a picked picture is never attached, the folded composer having dropped the picker's input", () => {
  const blur = { phone: true, opening: false, focusWithin: false };
  expect(composerFoldsOnBlur({ ...blur, picking: true })).toBe(false);
  expect(composerFoldsOnBlur({ ...blur, picking: false })).toBe(true);
});
