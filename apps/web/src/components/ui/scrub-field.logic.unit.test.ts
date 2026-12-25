import { expect, it } from "vite-plus/test";

import { heldOn, stepStart } from "./scrub-field.logic";

// witness: apps/web/src/components/ui/scrub-field.logic.ts |   from: new Set([...(held !== null && held.from.has(value) ? held.from : []), value, start]), →   from: new Set([...(held !== null ? held.from : []), value, start]),
it("UI-HELDSTEP: An arrow held in a number field goes one step on from its last press while the value shown is not drawn again yet, and on from a value somebody else set; breaks: presses faster than the page draws step from the same old value and are lost", () => {
  // 59 shown; the first press sets 60.
  const first = heldOn(null, "59px", stepStart("59px", null), "60px");
  // Still 59 shown: the next press starts from 60.
  expect(stepStart("59px", first)).toBe("60px");
  const second = heldOn(first, "59px", "60px", "61px");
  // The page has drawn the first press only: on from 61, never 60 again.
  expect(stepStart("60px", second)).toBe("61px");
  // Drawn up to the last press, or a value of somebody else's: on from what is shown.
  expect(stepStart("61px", second)).toBe("61px");
  expect(stepStart("300px", second)).toBe("300px");
  // A value of somebody else's ends the run: what it went from no longer holds.
  expect(stepStart("59px", heldOn(second, "300px", "300px", "301px"))).toBe("59px");
});
