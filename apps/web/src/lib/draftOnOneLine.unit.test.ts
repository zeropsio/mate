import { expect, it } from "vite-plus/test";
import { INLINE_FILE_PLACEHOLDER as F, INLINE_PICTURE_PLACEHOLDER as P } from "./composerPictures";
import { draftOnOneLine } from "./draftOnOneLine";

// witness: apps/web/src/lib/draftOnOneLine.ts | words.trim() || listWords(held) → words.trim()
it("WL-DRAFTLINE: A folded composer says its draft's words, and a draft of attachments alone says what it holds; breaks: a message of two photos shows an empty line beside a ready Send", () => {
  expect(draftOnOneLine(`${P}\nLook at this`)).toBe("Look at this");
  expect(draftOnOneLine(`${P}${P}\n`)).toBe("2 pictures");
  expect(draftOnOneLine(`${P}${F}${F}\n`)).toBe("1 picture and 2 files");
  expect(draftOnOneLine("")).toBe("");
});
