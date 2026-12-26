import { expect, it } from "vite-plus/test";

import { arrowStep, heldByScrub, typedEdit, type HeldSteps } from "./scrub-field.logic";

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

// witness: apps/web/src/components/ui/scrub-field.logic.ts | return to === start ? { held, edit: null } → return to === value ? { held, edit: null }
it("UI-TYPEDBACK: A number typed before the page draws an arrow's press is set against what the press set, once; breaks: up, then the old number typed, leaves the design one step off", () => {
  const up = press("59px", null, 1);
  const typed = (text: string, held: HeldSteps | null) =>
    typedEdit({ value: "59px", held }, text, { unit: "px" });
  const back = typed("59", up.held);
  expect(back?.edit).toBe("59px");
  // The same number typed again: nothing more to set.
  expect(typed("59", back!.held)?.edit).toBeNull();
  // A sum works on what the press set.
  expect(typed("+8", up.held)?.edit).toBe("68px");
  expect(typed("wide", up.held)).toBeNull();
});

// witness: apps/web/src/components/ui/scrub-field.logic.ts |   heldOn(null, value, from, to); → ({ ...heldOn(null, value, from, to), to: from ?? to });
it("UI-TYPEDAFTERDRAG: A number typed after a drag is set against what the drag set, not an arrow's press before it; breaks: up to 69, dragged back to 59, then 69 typed leaves the design at 59", () => {
  const typed = (value: string, held: HeldSteps) =>
    typedEdit({ value, held }, "69", { unit: "px" })?.edit;
  const dragged = heldByScrub("69px", "69px", "59px");
  // Before the page draws the drag, and after.
  expect(typed("69px", dragged)).toBe("69px");
  expect(typed("59px", dragged)).toBe("69px");
});
