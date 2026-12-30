// The editor's cut-out worker: started at the first Select subject, so the runtime loads only then.
import { cutMatte } from "./photoMatte.logic.ts";
import { place } from "./photoSelect.logic.ts";
import { cutOut } from "./photoSubject.ts";
import { buffersOf, serveWork } from "./photoWorkServe.ts";

serveWork(async (req) => {
  if (req.kind !== "subject") throw new Error(`${req.kind} is not this worker's`);
  const { small, pixels, w, h, ox, oy, size, base } = req.input;
  const t0 = performance.now();
  const cut = await cutOut(small, base);
  const t1 = performance.now();
  const made = cutMatte({ pixels, w, h, matte: cut.matte, mw: cut.side, mh: cut.side });
  const mask = place(made.mask, { w, h }, ox, oy, size);
  const t2 = performance.now();
  return {
    reply: {
      id: req.id,
      kind: "subject",
      mask,
      colours: made.colours,
      on: cut.on,
      matte: cut.matte,
      modelMs: t1 - t0,
      matteMs: t2 - t1,
    },
    transfer: buffersOf(mask, cut.matte, made.colours?.pixels),
  };
});
