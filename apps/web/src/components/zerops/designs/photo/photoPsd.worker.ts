// The editor's Photoshop worker: started with the first Photoshop file, so ag-psd loads only then.
import { openPsd, writePsd } from "./photoPsd.logic.ts";
import { buffersOf, serveWork } from "./photoWorkServe.ts";

serveWork(async (req) => {
  if (req.kind === "openPsd") {
    const opened = openPsd(req.input);
    return {
      reply: { id: req.id, kind: "openPsd", opened },
      transfer: buffersOf(opened.composite, ...opened.layers.flatMap((l) => [l.pixels, l.mask])),
    };
  }
  if (req.kind !== "writePsd") throw new Error(`${req.kind} is not this worker's`);
  const { bytes, notes } = writePsd(
    req.input.w,
    req.input.h,
    req.input.layers,
    req.input.composite,
  );
  return { reply: { id: req.id, kind: "writePsd", bytes, notes }, transfer: buffersOf(bytes) };
});
