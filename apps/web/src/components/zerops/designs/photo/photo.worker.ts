// The editor's worker: what works over many pixels on the CPU (healing, selections, the cut-out
// model and its matte), off the page's thread. One request at a time, answered in order.
import { heal } from "./photoHeal.logic.ts";
import { refineMatte } from "./photoMatte.logic.ts";
import { combine, feather, invert, lasso, place, wand } from "./photoSelect.logic.ts";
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
                  ? invert(was ?? new Uint8Array(make.size.w * make.size.h))
                  : make.mask;
        const mask =
          make.kind === "feather" || make.kind === "invert" ? made : combine(was, made, op);
        post({ id: req.id, kind: "select", mask }, [mask.buffer]);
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
          { id: req.id, kind: "subject", mask, on: cut.on, modelMs: t1 - t0, matteMs: t2 - t1 },
          [mask.buffer],
        );
      }
    } catch (error) {
      post({ id: req.id, kind: "failed", error: String(error) }, []);
    }
  });
});
