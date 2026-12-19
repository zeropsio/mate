import { expect, it } from "@effect/vitest";

import { makeLagTracker } from "./observability/lagTracker.ts";

// witness: apps/server/src/observability/lagTracker.ts | tick(now); → void now;
it("AW-STALLSPAN: A stall still under way when the event loop monitor takes its sample is counted in full in that sample, from the timer's last on-time firing, while a loop whose timer fired on time reads no lag; breaks: a stall that spans a sample is never recorded in the trace", () => {
  const lag = makeLagTracker(1000, 0);
  for (let now = 1000; now <= 20_000; now += 1000) lag.tick(now);
  expect([lag.take(20_000), lag.take(35_200)]).toEqual([0, 14_200]);
});
