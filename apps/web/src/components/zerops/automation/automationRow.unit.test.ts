import { expect, it } from "vite-plus/test";

import { automatedFace } from "./automationRow.logic";

// witness: apps/web/src/components/zerops/automation/automationRow.logic.ts | return task.waiting === true ? "needs" : "working"; → return task.waiting === true ? "needs" : "idle";
it("AUT-FACE: An automated Mate's face is at rest only when it is free for the next task; breaks: a Mate reads as free while HQ will hand it nothing, so a waiting task looks stuck for no reason", () => {
  const title = "Fix the checkout total";
  expect(automatedFace(null)).toBe("idle");
  expect(automatedFace({ title, done: true })).toBe("idle");
  expect(automatedFace({ title })).toBe("working");
  expect(automatedFace({ title, waiting: true })).toBe("needs");
});
