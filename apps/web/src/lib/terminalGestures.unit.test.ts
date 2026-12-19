import { expect, it } from "vite-plus/test";

import { ghosttyMouseButton, ghosttyMouseButtonFromButtons } from "./terminalGestures";

// witness: apps/web/src/lib/terminalGestures.ts | if ((buttons & 8) !== 0) return 8; → if ((buttons & 8) !== 0) return 4;
it("WL-SIDEBUTTONS: A mouse's Back and Forward buttons reach a terminal program as buttons 8 and 9, never as the wheel's 4 and 5; breaks: pressing Back in vim scrolls it up", () => {
  // [browser button, buttons mask while it is held, X11 button]
  const table: ReadonlyArray<readonly [number, number, number]> = [
    [0, 1, 1],
    [1, 4, 3],
    [2, 2, 2],
    [3, 8, 8],
    [4, 16, 9],
  ];
  for (const [button, buttons, x11] of table) {
    expect([ghosttyMouseButton(button), ghosttyMouseButtonFromButtons(buttons)]).toEqual([
      x11,
      x11,
    ]);
  }
});
