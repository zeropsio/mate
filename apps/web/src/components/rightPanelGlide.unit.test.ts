import { expect, it } from "vite-plus/test";

import { panelGlides } from "./rightPanelGlide";

// witness: apps/web/src/components/rightPanelGlide.ts |     before.open !== now.open →     true
it("RPB5: A side panel left open draws in its place from its conversation's first frame, the opening's effects run a second time included, and only opening or closing it in the conversation on view glides; breaks: the conversation is drawn centred, then taken 270 px left as the panel slides in", () => {
  const open = { conversation: "mate/conversation", open: true };
  const closed = { conversation: "mate/conversation", open: false };
  // The conversation opens with its panel standing open, and React runs that commit's effects again.
  expect(panelGlides(null, open)).toBe(false);
  expect(panelGlides(open, open)).toBe(false);
  // Another conversation opens beside its panel.
  expect(panelGlides({ conversation: "mate/other", open: false }, open)).toBe(false);
  // The person opens and closes the panel in the conversation on view.
  expect(panelGlides(closed, open)).toBe(true);
  expect(panelGlides(open, closed)).toBe(true);
});
