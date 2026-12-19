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
    '<button type="button" data-markdown-copy="![passing](status.svg)" data-markdown-image-opener>' +
    '<img src="status.svg" alt="passing"></button>' +
    '<img src="build.svg" alt="build"><img src="blank.svg" alt="">' +
    '<img src="secret.svg" alt="private" aria-hidden="true"><img src="hidden.svg" alt="private" hidden>' +
    "</td></tr></tbody>";
  expect(serializeTableElementToCsv(table)).toBe("Status\npassing build");
});

// witness: apps/web/src/markdown-clipboard.ts | if (element.tagName !== "SUP" && element.tagName !== "SUB") return null; → if (element.tagName !== "SUP") return null;
it("RP-COPY-SCRIPT-NUMBERS: A raised or lowered number copies as script digits, in text and in Copy as CSV, while a footnote's linked number copies as before; breaks: 10<sup>9</sup> pastes as 109 and H<sub>2</sub>O as H2O", () => {
  const message = document.createElement("div");
  message.innerHTML =
    "<p>10<sup>9</sup> and 10<sup>-3</sup> of H<sub>2</sub>O" +
    '<sup><a href="#fn-1" data-footnote-ref>1</a></sup></p>';
  expect(serializeRenderedMarkdownFragment(message)).toBe("10⁹ and 10⁻³ of H₂O1");
  const table = document.createElement("table");
  table.innerHTML = "<tbody><tr><td>10<sup>9</sup></td><td>CO<sub>2</sub></td></tr></tbody>";
  expect(serializeTableElementToCsv(table)).toBe("10⁹,CO₂");
  const details = document.createElement("div");
  details.innerHTML =
    '<div data-markdown-details data-markdown-details-open="false">' +
    "<button data-markdown-details-summary><span>10<sup>6</sup> rows</span></button></div>";
  expect(serializeRenderedMarkdownFragment(details)).toBe(
    "<details>\n<summary>10⁶ rows</summary>\n</details>",
  );
});

// witness: apps/web/src/markdown-clipboard.ts | if (node.hasAttribute("data-markdown-copy")) node.replaceWith(...node.childNodes); → if (node.hasAttribute("data-markdown-copy")) node.remove();
it("RP-COPY-PICTURE: A copied message keeps its pictures, as Markdown and as a picture in the rich copy, both with the address it was written with, while a press beside them stays out; breaks: a picture in a copied message vanishes, leaving its words with a gap", () => {
  const message = document.createElement("div");
  message.innerHTML =
    "<p>See " +
    '<button type="button" aria-label="Open chart" data-markdown-copy="![chart](./chart.png)" data-markdown-image-opener>' +
    '<img src="blob:drawn" alt="chart" data-markdown-src="./chart.png"></button> here</p>' +
    '<p>After<button type="button">Copy</button></p>';
  document.body.append(message);
  const range = document.createRange();
  range.selectNodeContents(message);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  const payload = chatMarkdownClipboardPayload(selection);
  expect(payload?.text).toBe("See ![chart](./chart.png) here\n\nAfter");
  const rich = document.createElement("div");
  rich.innerHTML = payload?.html ?? "";
  expect(rich.querySelector("img")?.getAttribute("alt")).toBe("chart");
  expect(rich.querySelector("img")?.getAttribute("src")).toBe("./chart.png");
  expect(rich.querySelector("button")).toBeNull();
  expect(rich.textContent).not.toContain("Copy");
  message.remove();
});
