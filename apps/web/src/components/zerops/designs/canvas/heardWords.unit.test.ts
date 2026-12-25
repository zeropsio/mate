// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";

import { heardWords } from "../frame/heardWords";

// witness: apps/web/src/components/zerops/designs/frame/heardWords.ts |       if (!own.has(element)) →       if (element)
it("CNV-HEARDTWO: Ana and Mira type in one line at once: when their letters are taken away, as Ben begins to write there, the line holds the page's own words; breaks: Ben's field opens with the first letter of Ana's word in it, and his save makes it a word of the page", () => {
  const line = document.createElement("p");
  line.innerHTML = "Our <b>menu</b>";
  const over = heardWords((element, words) => {
    element.textContent = words;
  });
  over.lay(line, "Our menu a");
  over.lay(line, "c Our menu");
  over.clear();
  expect(line.innerHTML).toBe("Our <b>menu</b>");
});
