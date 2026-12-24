import { describe, expect, it } from "vite-plus/test";

import { jobStoodAt } from "./runStepTime";

const JOB = {
  key: "job",
  title: "Sleep 15 minutes",
  state: "running",
  startedAt: "2026-12-24T23:10:00.000Z",
  endedAt: null,
  report: null,
} as const;

describe("a background job's time on its command's line", () => {
  // witness: apps/web/src/components/chat/runStepTime.ts | if (awaySince === null) return null; → if (awaySince !== undefined) return null;
  it("CS-AWAYJOB: Once the Mate is out of reach the row of its background command says how long it had run and counts no further; breaks: a stopped Mate's command goes on turning and counting as if it ran", () => {
    expect(jobStoodAt(JOB, "2026-12-24T23:11:37.000Z")).toBe("1m 37s");
    expect(jobStoodAt(JOB, null)).toBeNull();
  });
});
