import { expect, it } from "vite-plus/test";

import { arrowStep, type HeldSteps } from "./scrub-field.logic";

const press = (value: string, held: HeldSteps | null, steps: number, draft: string | null = null) =>
  arrowStep({ value, draft, held, step: 1, from: 0 }, steps, { unit: "px", max: 301 });

// witness: apps/web/src/components/ui/scrub-field.logic.ts |   from: new Set([...(held !== null && held.from.has(value) ? held.from : []), value, start]), →   from: new Set([...(held !== null ? held.from : []), value, start]),
it("UI-HELDSTEP: An arrow held in a number field goes one step on from its last press while the value shown is not drawn again yet, and on from a value somebody else set; breaks: presses faster than the page draws step from the same old value and are lost", () => {
  // 59 shown; the first press sets 60.
  const first = press("59px", null, 1);
  expect(first.edit).toBe("60px");
  // Still 59 shown: the next press starts from 60.
  const second = press("59px", first.held, 1);
  expect(second.edit).toBe("61px");
  // The page has drawn the first press only: on from 61, never 60 again.
  expect(press("60px", second.held, 1).edit).toBe("62px");
  // Drawn up to the last press, or a value of somebody else's: on from what is shown.
  expect(press("61px", second.held, 1).edit).toBe("62px");
  const theirs = press("300px", second.held, 1);
  expect(theirs.edit).toBe("301px");
  // A value of somebody else's ends the run: what it went from no longer holds.
  expect(press("59px", theirs.held, 1).edit).toBe("60px");
});

// witness: apps/web/src/components/ui/scrub-field.logic.ts | edit: to === start ? null : to } → edit: to === value ? null : to }
it("UI-ARROWBACK: An arrow pressed back before the page draws the first press sets the value back, and a press at the bound already set sets nothing; breaks: a quick up and down leaves the design one step off what the person asked for", () => {
  const up = press("59px", null, 1);
  expect(up.edit).toBe("60px");
  expect(press("59px", up.held, -1).edit).toBe("59px");
  const top = press("300px", null, 1);
  expect(top.edit).toBe("301px");
  expect(press("300px", top.held, 1).edit).toBeNull();
  // Typed words not set yet are where the press starts.
  expect(press("59px", null, -1, "80").edit).toBe("79px");
});
