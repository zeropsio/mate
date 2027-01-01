// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";

import { holdStage } from "../canvas/canvasFocus";
import type { DesignSessionStore } from "../designSession";
import { layOverApp } from "./photoOver";

// witness: apps/web/src/components/zerops/designs/pictures/photoOver.ts | app?.toggleAttribute("inert", true); → app?.toggleAttribute("inert", false);
it("PIC-KEYSOVER: While the photo editor stands over the app nothing under it can take a key, and once it is left the canvas has them; breaks: ⌫ in the editor deletes the photo on the page behind it, or ⌘Z after Done does nothing until the canvas is pressed", () => {
  document.body.innerHTML =
    '<div id="root"><div id="stage" tabindex="-1"></div></div><div id="over" tabindex="-1"></div>';
  const [app, stage, over] = ["root", "stage", "over"].map((id) => document.getElementById(id)!);
  const store = {
    subscribe: () => () => {},
    getState: () => ({ editingText: null }),
  } as unknown as DesignSessionStore;
  holdStage(store, stage!);
  stage!.focus();
  const leave = layOverApp(over!, store);
  expect([app!.hasAttribute("inert"), document.activeElement?.id]).toEqual([true, "over"]);
  leave();
  expect([app!.hasAttribute("inert"), document.activeElement?.id]).toEqual([false, "stage"]);
});
