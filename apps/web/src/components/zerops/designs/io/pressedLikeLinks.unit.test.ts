// @vitest-environment happy-dom
import { CONDITIONS_RUNTIME } from "@t3tools/shared/design/io/conditionsRuntime";
import { expect, it } from "vite-plus/test";

// witness: packages/shared/src/design/io/conditionsRuntime.ts |       if (!element.hasAttribute("tabindex")) element.tabIndex = 0; →       if (element.hasAttribute("tabindex")) element.tabIndex = 0;
it("PLY-FINGER: Words of a page that lead on can take the focus as a link can, in Play and at a public link alike, for both run this one script; breaks: on an iPhone a tap on Book in a page's head does nothing, for Safari gives it no click, and Tab never reaches it", () => {
  document.body.innerHTML =
    '<a data-go="book.html">Book</a><button data-go="book.html">Book an hour</button><a>Plain</a>';
  new Function(CONDITIONS_RUNTIME)();
  expect(
    [...document.querySelectorAll("a, button")].map((e) => e.getAttribute("tabindex")),
  ).toEqual(["0", null, null]);
});
