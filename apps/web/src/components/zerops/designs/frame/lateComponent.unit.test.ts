// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";

import { frameEnvelope, type ToFrame } from "./protocol";
import { FRAME_RUNTIME } from "./runtime";

const turns = async () => {
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
};
const morph = (body: string, version: number) =>
  window.dispatchEvent(
    new MessageEvent("message", {
      data: frameEnvelope({
        kind: "morph",
        imports: "",
        styles: "",
        bodyAttributes: {},
        body,
        viewport: "width=1440",
        html: {},
        animate: false,
        marked: false,
        version,
      } as ToFrame),
      source: window,
    }),
  );

// witness: apps/web/src/components/zerops/designs/frame/runtime.ts |           same.parentNode !== null && →           same.parentNode === null &&
it("FRM-LATECOMPONENT: Ana's page stands open while a component it uses is not there yet, marked so in its place; its file comes, with a blank line before its drawing, and the drawing stands there alone; breaks: “No component” stays beside the icon it stood for until she loads the page again", async () => {
  const page = (inside: string) =>
    `<p data-node="n1" data-node-id="c:p">${inside}Deployments</p><p data-node="n9" data-node-id="c:q">Next</p>`;
  const waiting = page(`<x-icon data-node="n2" data-node-id="c:i"></x-icon>`);
  document.body.innerHTML = waiting;
  Object.assign(globalThis, { CanvasRenderingContext2D: class {} });
  Object.assign(document, { getAnimations: () => [] });
  Object.defineProperty(document, "images", { configurable: true, value: [] });
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      [Symbol.iterator]: () => [][Symbol.iterator](),
      check: () => true,
      add: () => {},
      delete: () => true,
      ready: Promise.resolve(),
    }),
  });
  new Function(FRAME_RUNTIME)();
  await turns();
  morph(waiting, 1);
  await turns();
  const before = document.querySelector("x-icon")?.getAttribute("data-mate-missing");
  morph(page(`\n  <svg data-node="n2" data-node-id="c:i"><path></path></svg>\n`), 2);
  await turns();
  expect([
    before,
    [...document.querySelectorAll('[data-node-id="c:p"] > *')].map((one) =>
      one.tagName.toLowerCase(),
    ),
  ]).toEqual(["No component “icon”", ["svg"]]);
});
