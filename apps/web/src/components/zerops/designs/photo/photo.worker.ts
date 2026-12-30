// The editor's first worker: healing and selections, off the page's thread.
import { heal } from "./photoHeal.logic.ts";
import { cutMatte } from "./photoMatte.logic.ts";
import { combine, feather, invertSelection, lasso, place, wand } from "./photoSelect.logic.ts";
import type { SelectMake } from "./photoWork.ts";
import { buffersOf, serveWork } from "./photoWorkServe.ts";

serveWork(async (req) => {
  if (req.kind === "heal") {
    const out = heal(req.input);
    return { reply: { id: req.id, kind: "heal", out }, transfer: buffersOf(out.pixels) };
  }
  if (req.kind !== "select") throw new Error(`${req.kind} is not this worker's`);
  const { was, op, make } = req.input;
  const empty = () =>
    new Uint8Array(make.kind === "mask" ? make.mask.length : make.size.w * make.size.h);
  const made =
    make.kind === "wand"
      ? followEdge(
          make,
          wand(
            make.pixels,
            make.layer,
            make.ox,
            make.oy,
            make.size,
            make.x,
            make.y,
            make.tolerance,
            make.contiguous,
          ),
        )
      : make.kind === "lasso"
        ? lasso(make.points, make.size)
        : make.kind === "feather"
          ? feather(was ?? empty(), make.size, make.radius)
          : make.kind === "invert"
            ? invertSelection(was ?? empty())
            : make.mask;
  const mask = make.kind === "feather" || make.kind === "invert" ? made : combine(was, made, op);
  return { reply: { id: req.id, kind: "select", mask }, transfer: buffersOf(mask) };
});

/**
 * The wand's selection given an edge that follows the picture: its picked pixels brought to a
 * coarse grid (each cell the share picked) and handed to the matte step as a model's answer would
 * be, so a sky's pixels half covered by a needle are picked by half, and no halo is left when the
 * sky is changed. Every piece stays (a sky through needles is many).
 */
function followEdge(make: Extract<SelectMake, { kind: "wand" }>, picked: Uint8Array): Uint8Array {
  const { pixels, layer, ox, oy, size } = make;
  const { w, h } = layer;
  const g = Math.max(1, Math.round(Math.max(w, h) / 512));
  const mw = Math.ceil(w / g),
    mh = Math.ceil(h / g);
  const matte = new Float32Array(mw * mh),
    count = new Float32Array(mw * mh);
  for (let y = 0; y < h; y++) {
    const py = y + oy;
    if (py < 0 || py >= size.h) continue;
    for (let x = 0; x < w; x++) {
      const px = x + ox;
      if (px < 0 || px >= size.w) continue;
      const c = ((y / g) | 0) * mw + ((x / g) | 0);
      matte[c]! += picked[py * size.w + px]! / 255;
      count[c]! += 1;
    }
  }
  for (let c = 0; c < matte.length; c++) if (count[c]) matte[c]! /= count[c]!;
  // The wand's own picks are sure of their colour: seeds, one pixel in from their edge.
  const seeds = new Uint8Array(w * h);
  const pick = (x: number, y: number) => {
    const px = x + ox,
      py = y + oy;
    return px >= 0 && py >= 0 && px < size.w && py < size.h && picked[py * size.w + px]! > 0;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (pick(x, y) && pick(x - 1, y) && pick(x + 1, y) && pick(x, y - 1) && pick(x, y + 1))
        seeds[y * w + x] = 1;
  const cut = cutMatte({ pixels, w, h, matte, mw, mh, allPieces: true, seeds });
  return place(cut.mask, layer, ox, oy, size);
}
