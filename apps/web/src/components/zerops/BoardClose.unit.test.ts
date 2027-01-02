import { expect, it } from "vite-plus/test";

import { boardCloseSteps } from "./projectAutomation/boardClose";

// witness: apps/web/src/components/zerops/projectAutomation/boardClose.ts | (at.depth ?? 0) + 1 → 1
it("MN-BOARDCLOSE: Closing the Board goes back to the page it was opened from, past every page of its own opened since, and to no page of the app where a link opened it; breaks: the Task Board press stops at Task sources, or leaves the app for the page the link stood on", () => {
  expect([
    boardCloseSteps({ index: 3, depth: undefined }),
    boardCloseSteps({ index: 5, depth: 2 }),
    boardCloseSteps({ index: 0, depth: undefined }),
    boardCloseSteps({ index: 1, depth: 1 }),
  ]).toEqual([1, 3, null, null]);
});
