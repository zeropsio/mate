// @vitest-environment happy-dom

import type { RouterHistory } from "@tanstack/react-router";
import { expect, it, onTestFinished } from "vite-plus/test";

import { backClosesLayer } from "./backClosesLayer";

const history = { location: { pathname: "/", state: { __TSR_index: 3 } } };

/** What the router hears. */
let heard = 0;

const open = (name: string, closed: string[], mark = "") => {
  const portal = document.body.appendChild(document.createElement("div"));
  portal.dataset["floatingLayer"] = "";
  portal.innerHTML = `<div data-open><span></span><div data-open ${mark}></div></div>`;
  const popup = portal.querySelector("div > div > div")!;
  const close = () => (portal.remove(), void closed.push(name));
  popup.addEventListener("keydown", close);
  return close;
};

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
  backClosesLayer(() => {
    window.addEventListener("popstate", () => (heard += 1));
    return history as unknown as RouterHistory;
  });
  const told = async () => {
    for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
    return held.at(-1);
  };
  const closed: string[] = [];
  const press = () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));

  open("sheet", closed);
  expect(await told()).toBe(true);
  open("menu", closed);
  press();
  swipe();
  expect(closed).toEqual(["menu"]);
  const closeSelect = open("select", closed);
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

// witness: apps/web/src/lib/backClosesLayer.ts | && hasOwnEntry(layer) → && true
it("WL-BACK-SAME-PAGE: Back in a phone's browser closes a menu and keeps the page, also when only the address's search would change; a dialog with a history entry of its own is left to the router; breaks: Back over a Mate's menu in Settings leaves the Mate.", () => {
  const { matchMedia } = window;
  // The files that follow share this window: left so, each of them would draw for less motion.
  onTestFinished(() => void (window.matchMedia = matchMedia));
  window.matchMedia = () => ({ matches: true }) as MediaQueryList;
  history.location.pathname = window.location.pathname;
  let forward = 0;
  window.history.go = () => void (forward += 1);
  const popTo = (index: number) =>
    window.dispatchEvent(new PopStateEvent("popstate", { state: { __TSR_index: index } }));
  const closed: string[] = [];

  open("pipeline", closed, "data-closes-on-back");
  popTo(2);
  expect([heard, forward, closed]).toEqual([1, 0, []]);
  open("menu", closed);
  popTo(2);
  popTo(3);
  expect([heard, forward, closed]).toEqual([1, 1, ["menu"]]);
});
