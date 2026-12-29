// @vitest-environment happy-dom

import type { RouterHistory } from "@tanstack/react-router";
import { expect, it } from "vite-plus/test";

import { backClosesLayer } from "./backClosesLayer";

// witness: apps/web/src/lib/backClosesLayer.ts | (pressedOver === undefined || pressedOver === layer) → (true)
it("WL-BACK-LAYER: The iPhone app keeps its back swipe while a layer stands open, each swipe closes the top one alone, and a layer whose menu the swipe's own press closed stays; breaks: a swipe over an open sheet leaves the page, or closes two layers at once.", async () => {
  const held: boolean[] = [];
  let swipe = () => {};
  Object.assign(window, {
    mateShell: {
      holdBack: async (on: boolean) => void held.push(on),
      onBack: (listener: () => void) => ((swipe = listener), () => {}),
    },
  });
  backClosesLayer({} as RouterHistory);
  const told = async () => {
    for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
    return held.at(-1);
  };
  const closed: string[] = [];
  const open = (name: string) => {
    const portal = document.body.appendChild(document.createElement("div"));
    portal.dataset["floatingLayer"] = "";
    portal.innerHTML = "<div data-open><span></span><div data-open></div></div>";
    const popup = portal.querySelector("div > div > div")!;
    const close = () => (portal.remove(), void closed.push(name));
    popup.addEventListener("keydown", close);
    return close;
  };
  const press = () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));

  open("sheet");
  expect(await told()).toBe(true);
  open("menu");
  press();
  swipe();
  expect(closed).toEqual(["menu"]);
  const closeSelect = open("select");
  press();
  closeSelect();
  swipe();
  expect(closed).toEqual(["menu", "select"]);
  expect(await told()).toBe(true);
  press();
  swipe();
  expect(closed).toEqual(["menu", "select", "sheet"]);
  expect(await told()).toBe(false);
});
