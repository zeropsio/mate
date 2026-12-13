import { expect, it } from "vite-plus/test";

import { approvalText } from "./approvalText";

const shown = (text: string) =>
  approvalText(text).parts.map((part) => (part.named ? `[${part.text}]` : part.text));

// witness: apps/web/src/components/chat/approvalText.ts | \p{Zl}\p{Zp}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu; → \p{Zl}\p{Zp}]/gu;
it("CS-UNDRAWN: An approval names each character a screen would not draw, a carriage return, a bidi override or a zero-width space, and leaves an emoji's own joiner whole; breaks: a command reads on the card differently from what runs", () => {
  expect(shown("echo safe\r rm -rf ~")).toEqual(["echo safe", "[\\r]", " rm -rf ~"]);
  expect(shown("cat ‮txt.exe")).toEqual(["cat ", "[U+202E]", "txt.exe"]);
  expect(shown("git push​​ --force")).toEqual(["git push", "[U+200BU+200B]", " --force"]);
  expect(shown("echo \u{1F468}‍\u{1F469}‍\u{1F467}\n")).toEqual([
    "echo \u{1F468}‍\u{1F469}‍\u{1F467}\n",
  ]);
});
