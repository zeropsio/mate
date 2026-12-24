import { expect, it } from "vite-plus/test";

import { wheelOwner } from "./wheelOwner";

// witness: apps/web/src/components/zerops/designs/canvas/wheelOwner.ts | if (pinch) return over === "cover" ? "nobody" : "canvas"; → if (pinch) return over === "design" ? "canvas" : "control";
it("CNV-WHEELOWNER: A pinch over anything of a design is never the browser's: it zooms the canvas, also over a note, a bar or a card, and does nothing over a view that covers it; a turn scrolls the control it is over, and over a note with nothing to scroll it moves the canvas; breaks: pinching over a note zooms the whole app", () => {
  const cases = [
    // over, pinch, scrolls, whose
    ["canvas", true, false, "canvas"],
    ["canvas", false, false, "canvas"],
    ["design", true, false, "canvas"],
    ["design", true, true, "canvas"],
    ["design", false, false, "canvas"],
    ["design", false, true, "control"],
    ["control", true, false, "canvas"],
    ["control", false, false, "control"],
    ["cover", true, false, "nobody"],
    ["cover", false, true, "control"],
  ] as const;
  for (const [over, pinch, scrolls, whose] of cases)
    expect([over, pinch, scrolls, wheelOwner({ over, pinch, scrolls })]).toEqual([
      over,
      pinch,
      scrolls,
      whose,
    ]);
});
