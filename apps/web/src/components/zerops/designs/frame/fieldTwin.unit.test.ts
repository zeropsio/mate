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

/** A new text, as the Text tool makes it: every one reads like every other until typed in. */
const text = (node: string, id: string) =>
  `<p class="shrink-0 w-fit" data-node="${node}" data-node-id="${id}">Text</p>`;
const ANA = "s:ana:7:0";
const BEN = "s:ben:3:0";
const CLEO = "s:cleo:5:0";

// witness: apps/web/src/components/zerops/designs/frame/runtime.ts |     fieldById = editing && fieldId !== null && idsWanted.size > 0 ? fieldId : null; →     fieldById = null;
it("FRM-FIELDTWIN: Ana's field is open in her new text when Ben's new text, byte for byte alike, comes in right before it and Cleo's right after it, the canvas naming her field by a place that is theirs: her field stays her own element by its id, open and with the keys, theirs stand beside it; breaks: her caret goes into Ben's text and both people's words end in one", async () => {
  document.body.innerHTML = text("n1", ANA);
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
  tell(morph(text("n1", ANA), 1, "n1"));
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
  tell(morph(`${text("n1", BEN)}${text("n2", ANA)}`, 2, "n1"));
  await turns();
  expect(seen()).toEqual({ same: true, keys: true, open: "true", order: [BEN, ANA] });
  // Cleo's comes in after hers; the canvas names hers as Cleo's place.
  tell(morph(`${text("n1", BEN)}${text("n2", ANA)}${text("n3", CLEO)}`, 3, "n3"));
  await turns();
  expect(seen()).toEqual({ same: true, keys: true, open: "true", order: [BEN, ANA, CLEO] });
});
