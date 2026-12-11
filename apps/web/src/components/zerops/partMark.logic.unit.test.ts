import { expect, it } from "vite-plus/test";

import { PART_MARK } from "./addresses/partMark.logic.ts";

// witness: apps/web/src/components/zerops/addresses/partMark.logic.ts |   asleep: { shape: "moon", tone: "neutral", breathes: false }, →   asleep: { shape: "dot", tone: "neutral", breathes: false },
it("MN-PARTSHAPE: A part's tile tells asleep and didn't build from running by a shape of their own, and starting up by its breath, not by colour alone; breaks: a person who cannot tell the colours apart opens a sleeping or broken part as if it ran", () => {
  const { running, asleep, busy, failed } = PART_MARK;
  expect(new Set([running.shape, asleep.shape, failed.shape]).size).toBe(3);
  expect([running.breathes, busy.breathes]).toEqual([false, true]);
});
