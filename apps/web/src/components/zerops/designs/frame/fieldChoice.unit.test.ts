// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";

import { choosesWhole } from "./fieldChoice";

// witness: apps/web/src/components/zerops/designs/frame/fieldChoice.ts |   return range.toString() === all.toString(); →   return range.startContainer === element;
it("FRM-WHOLECHOSEN: A field whose every letter is chosen, by the field's own choice or by the browser's ends inside its words, reads as chosen whole; a caret, or a part of the words, does not; breaks: the page's words laid anew under a new text's field put the caret after its placeholder, and what is typed goes in behind it", () => {
  const element = document.createElement("p");
  element.textContent = "Text";
  document.body.append(element);
  const selection = window.getSelection()!;
  const words = element.firstChild!;
  const read = (start: number, end: number) => {
    const range = document.createRange();
    range.setStart(words, start);
    range.setEnd(words, end);
    selection.removeAllRanges();
    selection.addRange(range);
    return choosesWhole(element, selection);
  };
  selection.selectAllChildren(element);
  const whole = choosesWhole(element, selection);
  expect([whole, read(0, 4), read(4, 4), read(1, 4)]).toEqual([true, true, false, false]);
});
