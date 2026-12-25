// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";

import type { DesignSessionStore } from "../designSession";
import { backToNow, fieldKeeps, holdStage } from "./canvasFocus";

// witness: apps/web/src/components/zerops/designs/canvas/canvasFocus.ts | return held === undefined ? hasWords(field) : wordsOf(field) !== held; → return hasWords(field);
it("CNV-FIELDUNDO: ⌘Z in a panel field is the field's only while it holds typing of hers since it got the keys; clicked into, taken back to what it held, or set, ⌘Z is the page's again; breaks: ⌘Z in the X field she only clicked does nothing at all", () => {
  const stage = document.createElement("div");
  const field = document.createElement("input");
  stage.append(field);
  document.body.append(stage);
  const letGo = holdStage({} as DesignSessionStore, stage);
  field.value = "240";
  field.focus();
  const pressed = (): boolean => {
    const event = new KeyboardEvent("keydown", { code: "KeyZ", metaKey: true, bubbles: true });
    let kept = false;
    field.addEventListener("keydown", (one) => (kept = fieldKeeps(one)), { once: true });
    field.dispatchEvent(event);
    return kept;
  };
  expect(pressed()).toBe(false);
  field.value = "24";
  field.dispatchEvent(new Event("input", { bubbles: true }));
  expect(pressed()).toBe(true);
  field.value = "240";
  expect(pressed()).toBe(false);
  field.value = "30";
  field.dispatchEvent(new Event("change", { bubbles: true }));
  expect(pressed()).toBe(false);
  letGo();
  stage.remove();
});

// witness: apps/web/src/components/zerops/designs/canvas/canvasFocus.ts | (event.code === "KeyZ" || (event.code === "KeyY" && !event.shiftKey)) && → event.code === "KeyY" &&
it("CNV-LOOKUNDO: While an earlier moment is looked at, ⌘Z and ⇧⌘Z (and ⌘Y) bring the design back to now and change nothing else; a field typed into keeps its own; breaks: ⌘Z under a look does nothing, or changes the design unseen beneath it", () => {
  const key = (code: string, more: KeyboardEventInit = {}) =>
    new KeyboardEvent("keydown", { code, metaKey: true, ...more });
  expect([
    backToNow(key("KeyZ")),
    backToNow(key("KeyZ", { shiftKey: true })),
    backToNow(key("KeyY")),
    backToNow(key("KeyD")),
    backToNow(new KeyboardEvent("keydown", { code: "KeyZ" })),
  ]).toEqual([true, true, true, false, false]);
});
