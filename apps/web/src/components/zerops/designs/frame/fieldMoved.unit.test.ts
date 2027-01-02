// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";

import { frameEnvelope, type ToFrame } from "./protocol";
import { FRAME_RUNTIME } from "./runtime";

const turns = async () => {
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
};
/** A message from the canvas, as the frame's window hears it. */
const tell = (message: ToFrame) =>
  window.dispatchEvent(
    new MessageEvent("message", { data: frameEnvelope(message), source: window }),
  );
const morph = (body: string, version: number, editing: string): ToFrame => ({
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
  editing,
});

/** The frame's runtime, started once for this file on what a browser has and happy-dom lacks. */
let started: Promise<void> | null = null;
const runtime = () =>
  (started ??= (async () => {
    // The runtime only asks whether it can draw pages, which faces are coming, which animations
    // run and which pictures stand.
    Object.assign(globalThis, { CanvasRenderingContext2D: function CanvasRenderingContext2D() {} });
    Object.assign(document, { getAnimations: () => [] });
    Object.defineProperty(document, "images", { configurable: true, value: [] });
    const faces = new Set<unknown>();
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: Object.assign(new EventTarget(), {
        [Symbol.iterator]: () => faces[Symbol.iterator](),
        check: () => true,
        add: (face: unknown) => faces.add(face),
        delete: (face: unknown) => faces.delete(face),
        ready: Promise.resolve(),
      }),
    });
    new Function(FRAME_RUNTIME)();
    await turns();
  })());

// witness: apps/web/src/components/zerops/designs/frame/runtime.ts |             (cursor.compareDocumentPosition(same) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 →             false
it("FRM-FIELDMOVED: Ana's field is open in the text she just made at the end of the page, and her Mate's answer draws the page with her text first: her field stays where she types, the very element, open and with the keys, the page in its new order; breaks: the frame moves her element and takes the keys from it, and her field closes under her hands", async () => {
  const A = `<div data-node="n1" data-node-id="c:a">A</div><div data-node="n2" data-node-id="c:b">B</div><p data-node="n3" data-node-id="s:ana:7:0">Text</p>`;
  const B = `<p data-node="n1" data-node-id="s:ana:7:0">Text</p><div data-node="n2" data-node-id="c:a">A</div><div data-node="n3" data-node-id="c:b">B</div>`;
  document.body.innerHTML = A;
  await runtime();
  tell(morph(A, 1, "n3"));
  await turns();
  tell({ kind: "text-edit", node: "n3" });
  await turns();
  const field = document.querySelector('[data-node-id="s:ana:7:0"]');
  tell(morph(B, 2, "n1"));
  await turns();
  expect({
    same: document.querySelector('[data-node-id="s:ana:7:0"]') === field,
    keys: document.activeElement === field,
    open: field?.getAttribute("contenteditable"),
    order: [...document.body.children].map((one) => one.getAttribute("data-node-id")),
  }).toEqual({ same: true, keys: true, open: "true", order: ["s:ana:7:0", "c:a", "c:b"] });
});

/** A new text, as the Text tool makes it: every one reads like every other until typed in. */
const text = (node: string, id: string) =>
  `<p class="shrink-0 w-fit" data-node="${node}" data-node-id="${id}">Text</p>`;
const ANA = "s:ana:7:0";
const BEN = "s:ben:3:0";
const CLEO = "s:cleo:5:0";

// witness: apps/web/src/components/zerops/designs/frame/runtime.ts |     fieldById = editing && fieldId !== null && idsWanted.size > 0 ? fieldId : null; →     fieldById = null;
it("FRM-FIELDTWIN: Ana's field is open in her new text when Ben's new text, byte for byte alike, comes in right before it and Cleo's right after it, the canvas naming her field by a place that is theirs: her field stays her own element by its id, open and with the keys, theirs stand beside it; breaks: her caret goes into Ben's text and both people's words end in one", async () => {
  // Her field from before closed: a page of her new text alone.
  await runtime();
  tell({ kind: "text-edit", node: null });
  await turns();
  tell(morph(text("n1", ANA), 11, "n1"));
  await turns();
  tell({ kind: "text-edit", node: "n1", id: ANA });
  await turns();
  const field = document.querySelector(`[data-node-id="${ANA}"]`);
  const seen = () => ({
    same: document.querySelector(`[data-node-id="${ANA}"]`) === field,
    keys: document.activeElement === field,
    open: field?.getAttribute("contenteditable"),
    order: [...document.body.querySelectorAll("p")].map((one) => one.getAttribute("data-node-id")),
  });
  // Ben's comes in before hers; the canvas, by likeness, names hers as his place.
  tell(morph(`${text("n1", BEN)}${text("n2", ANA)}`, 12, "n1"));
  await turns();
  expect(seen()).toEqual({ same: true, keys: true, open: "true", order: [BEN, ANA] });
  // Cleo's comes in after hers; the canvas names hers as Cleo's place.
  tell(morph(`${text("n1", BEN)}${text("n2", ANA)}${text("n3", CLEO)}`, 13, "n3"));
  await turns();
  expect(seen()).toEqual({ same: true, keys: true, open: "true", order: [BEN, ANA, CLEO] });
});

// witness: apps/web/src/components/zerops/designs/frame/runtime.ts |       if (cursor !== null && cursor.parentNode !== fromParent) cursor = skip(put.nextSibling); →       if (cursor === null) cursor = skip(put.nextSibling);
it("FRM-WRAPPED: Ana's Mate puts the table of her open page into a new box, rewrites the line under it and takes the next section out: the page shows the box with the table once, the new line, and the next section gone; breaks: the page is new down to the table and old from there on, until something else changes it", async () => {
  const table = `<div data-node-id="t"><p data-node-id="r">Row</p></div>`;
  const BEFORE = `<section data-node-id="one">${table}<p data-node-id="key">Old key</p></section><section data-node-id="two">Second</section><section data-node-id="end">End</section>`;
  const AFTER = `<section data-node-id="one"><div data-node-id="box">${table}</div><p data-node-id="key">New key</p></section><section data-node-id="end">End</section>`;
  await runtime();
  tell({ kind: "text-edit", node: null });
  await turns();
  tell(morph(BEFORE, 21, "none"));
  await turns();
  try {
    tell(morph(AFTER, 22, "none"));
  } catch {
    // A browser only reports what a listener throws: the page stays as it then stands.
  }
  await turns();
  expect(document.body.innerHTML).toBe(AFTER);
});

// witness: apps/web/src/components/zerops/designs/frame/runtime.ts |         const now = nameNow(node); →         const now = node;
it("FRM-CARRIEDRENAMED: Ben pulls the stamp across Ana's page and Juno's write puts a pin before it, which names the page's elements anew: the stamp stays beside Ben's hand, and the pin stands where Juno put it; breaks: the stamp snaps back to where it began until Ben's let-go is saved, and the pin that took its old name travels in its place", async () => {
  const BEFORE = `<div data-node="n1" data-node-id="headline">Cabins</div><div data-node="n2" data-node-id="stamp">Open</div>`;
  const AFTER = `<div data-node="n1" data-node-id="headline">Cabins</div><div data-node="n2" data-node-id="pin">Pin</div><div data-node="n3" data-node-id="stamp">Open</div>`;
  await runtime();
  tell({ kind: "text-edit", node: null });
  await turns();
  tell(morph(BEFORE, 31, "none"));
  await turns();
  tell({ kind: "carried", who: "ben", moves: { n2: [580, 0] } });
  await turns();
  tell(morph(AFTER, 32, "none"));
  await turns();
  const shifted = (id: string) =>
    (
      document.querySelector(`[data-node-id="${id}"]`) as HTMLElement | null
    )?.style.getPropertyValue("translate") ?? "";
  expect({ stamp: shifted("stamp"), pin: shifted("pin") }).toEqual({
    stamp: "580px 0px",
    pin: "",
  });
});
