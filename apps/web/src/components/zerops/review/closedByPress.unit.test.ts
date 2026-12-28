// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";

import { closedByPress, pressClosed } from "./closedByPress";

const fires = (type: string) => window.dispatchEvent(new Event(type));

// witness: apps/web/src/components/zerops/review/closedByPress.ts | return closed === key; → return false;
it("RV-OWNDOOR: A press on the door of the open side window closes it and does not open it again, and the next press on that door opens it; breaks: the person presses the row whose review is open to be rid of it, and the review opens again under the same press", () => {
  for (const ends of ["click", "pointerdown", "keydown"]) {
    closedByPress("change:14");
    expect(pressClosed("change:14")).toBe(true);
    expect(pressClosed("change:15")).toBe(false);
    fires(ends);
    expect(pressClosed("change:14")).toBe(false);
  }
});
