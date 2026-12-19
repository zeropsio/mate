// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";

import {
  chatMarkdownClipboardPayload,
  serializeRenderedMarkdownFragment,
  serializeTableElementToCsv,
} from "./markdown-clipboard";

// witness: apps/web/src/markdown-clipboard.ts | if (node.previousSibling?.nodeName === "BR") → if (node.previousSibling?.nodeName === "br")
it("RP-COPY-LINE-BREAK: A copied chat message keeps each of its line breaks once; breaks: every line break of a multi-line message pastes as a blank line between paragraphs", () => {
  const message = document.createElement("div");
  message.innerHTML = "<p>first line<br>\nsecond line<br>\nthird line</p>";
  expect(serializeRenderedMarkdownFragment(message)).toBe("first line\nsecond line\nthird line");
});

// witness: apps/web/src/markdown-clipboard.ts | } else if (node instanceof Element && startsLine(node) && !node.closest("table")) { → } else if (node instanceof Element && startsLine(node) && node.closest("table")) {
it("RP-COPY-TRIPLE-CLICK: A triple-clicked paragraph copies as its own words, without the empty shell of the block after it; breaks: the copy ends in a bare `##`, an empty fence or a callout's marker", () => {
  for (const next of [
    "<h2>Next steps</h2>",
    '<blockquote><p data-markdown-copy="[!NOTE]\n">Note</p><p>Check the logs.</p></blockquote>',
    '<div data-language="ts"><pre><code>const a = 1;</code></pre></div>',
  ]) {
    const message = document.createElement("div");
    message.innerHTML = `<p>Intro words here</p>${next}`;
    document.body.append(message);
    const range = document.createRange();
    range.setStart(message.querySelector("p")!.firstChild!, 0);
    const walker = document.createTreeWalker(message.lastElementChild!, NodeFilter.SHOW_TEXT);
    range.setEnd(walker.nextNode()!, 0);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    expect(chatMarkdownClipboardPayload(selection)?.text).toBe("Intro words here");
    message.remove();
  }
});

// witness: apps/web/src/markdown-clipboard.ts | text += ` ${element.getAttribute("alt") ?? ""} `; → text += "";
it("RP-CSV-PICTURE-WORDS: Copy as CSV keeps the words of a picture in a cell, a badge's or a chart's, and leaves out decorative and hidden pictures; breaks: a status column of badges copies as empty cells", () => {
  const table = document.createElement("table");
  table.innerHTML =
    "<thead><tr><th>Status</th></tr></thead><tbody><tr><td>" +
    '<button type="button" data-markdown-image-opener><img src="status.svg" alt="passing"></button>' +
    '<img src="build.svg" alt="build"><img src="blank.svg" alt="">' +
    '<img src="secret.svg" alt="private" aria-hidden="true"><img src="hidden.svg" alt="private" hidden>' +
    "</td></tr></tbody>";
  expect(serializeTableElementToCsv(table)).toBe("Status\npassing build");
});
