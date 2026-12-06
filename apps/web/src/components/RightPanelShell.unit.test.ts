import { expect, it } from "vite-plus/test";

import { getPreviewPanelMaxWidth, openingPanelWidth } from "./RightPanelShell";

// witness: apps/web/src/components/RightPanelShell.tsx |     Math.min(preferred, Math.floor(rowWidth) - SIBLING_COLUMN_OPENING_WIDTH), →     Math.min(preferred, Math.floor(rowWidth) - SIBLING_COLUMN_MIN_WIDTH),
it("RPB+1: A side panel nobody has resized opens leaving the conversation 485 px, down to the panel's own 360; a person can still drag it out until the conversation is 360; breaks: at 1280 the panel opens at 485 and the conversation's steps and composer are squeezed to 360", () => {
  // 1786 with the menu open: a row of 1351 keeps the panel's own 540.
  expect(openingPanelWidth(540, 1351)).toBe(540);
  // 1280 with the menu open: a row of 845 opens the panel at 360, the conversation at 485 (P101) ...
  expect(openingPanelWidth(540, 845)).toBe(360);
  // ... and a drag may take it to 485, the conversation to 360 (P102).
  expect(getPreviewPanelMaxWidth(1280, 845)).toBe(485);
  // Between the two, the panel gives way first.
  expect(openingPanelWidth(540, 960)).toBe(475);
  // A row too narrow for both still opens the panel at its minimum.
  expect(openingPanelWidth(540, 600)).toBe(360);
});
