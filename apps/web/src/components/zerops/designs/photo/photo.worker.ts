// The editor's worker: what works over many pixels on the CPU (healing, selections, the cut-out
// model and its matte), off the page's thread. One request at a time, answered in order.
import { heal } from "./photoHeal.logic.ts";
import { refineMatte } from "./photoMatte.logic.ts";
import { combine, feather, invertSelection, lasso, place, wand } from "./photoSelect.logic.ts";
import { cutOut } from "./photoSubject.ts";
import type { WorkReply, WorkRequest } from "./photoWork.ts";

const post = (reply: WorkReply, transfer: Array<Transferable>) =>
  (self as unknown as Worker).postMessage(reply, transfer);

let queue: Promise<void> = Promise.resolve();
self.addEventListener("message", (e: MessageEvent<WorkRequest>) => {
  const req = e.data;
  queue = queue.then(async () => {
    try {
      if (req.kind === "heal") {
        const out = heal(req.input);
        post({ id: req.id, kind: "heal", out }, [out.pixels.buffer]);
      } else if (req.kind === "select") {
        const { was, op, make } = req.input;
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
                ? feather(was ?? new Uint8Array(make.size.w * make.size.h), make.size, make.radius)
                : make.kind === "invert"
                  ? invertSelection(was ?? new Uint8Array(make.size.w * make.size.h))
                  : make.mask;
        const mask =
          make.kind === "feather" || make.kind === "invert" ? made : combine(was, made, op);
        post({ id: req.id, kind: "select", mask }, [mask.buffer]);
      } else if (req.kind === "openPsd") {
        // ag-psd loads with the first Photoshop file, not with the editor.
        const { openPsd } = await import("./photoPsd.logic.ts");
        const opened = openPsd(req.input);
        const transfer = [
          ...opened.layers.flatMap((l) => [l.pixels?.buffer, l.mask?.buffer]),
          opened.composite?.buffer,
        ].filter((b): b is ArrayBuffer => b instanceof ArrayBuffer);
        post({ id: req.id, kind: "openPsd", opened }, [...new Set(transfer)]);
      } else if (req.kind === "writePsd") {
        const { writePsd } = await import("./photoPsd.logic.ts");
        const { bytes, notes } = writePsd(
          req.input.w,
          req.input.h,
          req.input.layers,
          req.input.composite,
        );
        post({ id: req.id, kind: "writePsd", bytes, notes }, [bytes.buffer as ArrayBuffer]);
      } else {
        const { model, small, pixels, w, h, ox, oy, size, base } = req.input;
        const t0 = performance.now();
        const cut = await cutOut(model, small, base);
        const t1 = performance.now();
        const mask = place(
          refineMatte({ pixels, w, h, matte: cut.matte, mw: cut.side, mh: cut.side }),
          { w, h },
          ox,
          oy,
          size,
        );
        const t2 = performance.now();
        post(
          {
            id: req.id,
            kind: "subject",
            mask,
            on: cut.on,
            matte: cut.matte,
            modelMs: t1 - t0,
            matteMs: t2 - t1,
          },
          [mask.buffer, cut.matte.buffer as ArrayBuffer],
        );
      }
    } catch (error) {
      post({ id: req.id, kind: "failed", error: String(error) }, []);
    }
  });
});
