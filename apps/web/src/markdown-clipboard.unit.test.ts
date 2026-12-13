// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";

import { serializeRenderedMarkdownFragment } from "./markdown-clipboard";

// witness: apps/web/src/markdown-clipboard.ts | if (node.previousSibling?.nodeName === "BR") → if (node.previousSibling?.nodeName === "br")
it("RP-COPY-LINE-BREAK: A copied chat message keeps each of its line breaks once; breaks: every line break of a multi-line message pastes as a blank line between paragraphs", () => {
  const message = document.createElement("div");
  message.innerHTML = "<p>first line<br>\nsecond line<br>\nthird line</p>";
  expect(serializeRenderedMarkdownFragment(message)).toBe("first line\nsecond line\nthird line");
});
