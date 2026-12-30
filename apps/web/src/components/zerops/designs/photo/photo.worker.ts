// The editor's first worker: healing and selections, off the page's thread.
import { heal } from "./photoHeal.logic.ts";
import { combine, feather, invertSelection, lasso, wand } from "./photoSelect.logic.ts";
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
      ? wand(
          make.pixels,
          make.layer,
          make.ox,
          make.oy,
          make.size,
          make.x,
          make.y,
          make.tolerance,
          make.contiguous,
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
