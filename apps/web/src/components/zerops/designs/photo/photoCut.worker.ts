// The editor's cut-out worker: started at the first Select an object, so the runtime loads only then.
import { cutMatte, type Cut } from "./photoMatte.logic.ts";
import { place } from "./photoSelect.logic.ts";
import { pick, readPicture, SAM_MASK, SAM_SIDE, type Read } from "./photoSam.ts";
import type { LayerInput } from "./photoWork.ts";
import { buffersOf, serveWork } from "./photoWorkServe.ts";

// The layer Segment Anything read last, for the presses on it.
let held: { read: Read; layer: LayerInput } | null = null;

serveWork(async (req) => {
  if (req.kind === "read") {
    const read = await readPicture(req.input.small, req.input.base);
    held = { read, layer: req.input };
    return { reply: { id: req.id, kind: "read", on: read.on, ms: read.ms }, transfer: [] };
  }
  if (req.kind === "hover" || req.kind === "pick") {
    if (!held) throw new Error("Nothing has been read to pick from");
    const { read, layer } = held;
    const { pixels, w, h, ox, oy, size, base } = layer;
    const got = await pick(
      read,
      req.input.map((p) => ({ x: (p.x / w) * SAM_SIDE, y: (p.y / h) * SAM_SIDE, keep: p.keep })),
      base,
    );
    if (req.kind === "hover") {
      const mask = Uint8Array.from(got.matte, (v) => Math.round(v * 255));
      return {
        reply: { id: req.id, kind: "hover", mask, side: SAM_MASK },
        transfer: [mask.buffer],
      };
    }
    const t1 = performance.now();
    const made = matteInBox(pixels, w, h, got.matte, req.input);
    const mask = place(made.mask, { w, h }, ox, oy, size);
    const t2 = performance.now();
    return {
      reply: {
        id: req.id,
        kind: "cut",
        mask,
        colours: made.colours,
        on: read.on,
        matte: got.matte,
        modelMs: got.ms,
        matteMs: t2 - t1,
      },
      transfer: buffersOf(mask, made.colours?.pixels),
    };
  }
  throw new Error(`${req.kind} is not this worker's`);
});

/**
 * The matte step on the object's own box (its answer and a margin), not the whole layer: at 12 MP
 * that is most of the time saved. The answer is a square of cells over the layer; the box is whole
 * cells, so the cells keep their place.
 */
function matteInBox(
  pixels: Uint8Array,
  w: number,
  h: number,
  matte: Float32Array,
  presses: ReadonlyArray<{ readonly x: number; readonly y: number; readonly keep: boolean }>,
): Cut {
  const n = SAM_MASK;
  let c0 = n,
    r0 = n,
    c1 = -1,
    r1 = -1;
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (matte[r * n + c]! >= 0.05) {
        c0 = Math.min(c0, c);
        c1 = Math.max(c1, c);
        r0 = Math.min(r0, r);
        r1 = Math.max(r1, r);
      }
  if (c1 < 0) return { mask: new Uint8Array(w * h), colours: null };
  const margin = 8;
  c0 = Math.max(0, c0 - margin);
  r0 = Math.max(0, r0 - margin);
  c1 = Math.min(n - 1, c1 + margin);
  r1 = Math.min(n - 1, r1 + margin);
  const x0 = Math.round((c0 * w) / n),
    x1 = Math.round(((c1 + 1) * w) / n),
    y0 = Math.round((r0 * h) / n),
    y1 = Math.round(((r1 + 1) * h) / n);
  const bw = x1 - x0,
    bh = y1 - y0,
    mw = c1 - c0 + 1,
    mh = r1 - r0 + 1;
  const sub = new Uint8Array(bw * bh * 4);
  for (let y = 0; y < bh; y++)
    sub.set(pixels.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x1) * 4), y * bw * 4);
  const part = new Float32Array(mw * mh);
  for (let r = 0; r < mh; r++)
    part.set(matte.subarray((r0 + r) * n + c0, (r0 + r) * n + c1 + 1), r * mw);
  const cut = cutMatte({
    pixels: sub,
    w: bw,
    h: bh,
    matte: part,
    mw,
    mh,
    side: Math.max(w, h),
    pressed: presses.filter((p) => p.keep).map((p) => ({ x: p.x - x0, y: p.y - y0 })),
  });
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < bh; y++) mask.set(cut.mask.subarray(y * bw, (y + 1) * bw), (y0 + y) * w + x0);
  return {
    mask,
    colours: cut.colours && { ...cut.colours, x: cut.colours.x + x0, y: cut.colours.y + y0 },
  };
}
