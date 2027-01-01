// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";

import { openCards } from "./openCards";

// witness: apps/web/src/components/zerops/designs/photo/openCards.ts | :is([data-open],[data-ending-style]) → :is([data-open],[data-closed])
it("PHO-CLOSEDMENU: A menu of the app that stays in the page closed is no open card of the photo editor's; one that stands open or is just closing is; breaks: with the chat's closed menu in the page no brush, heal, lasso or pull does anything on the photo, and Escape never leaves", () => {
  document.body.innerHTML = [
    '<div data-slot="menu-popup" data-closed id="kept"></div>',
    '<div data-slot="popover-popup" data-open id="layers"></div>',
    '<div data-slot="select-popup" data-closed data-ending-style id="blend"></div>',
  ].join("");
  expect(openCards().map((card) => card.id)).toEqual(["layers", "blend"]);
});
