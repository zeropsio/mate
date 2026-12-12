import { describe, expect, it } from "vite-plus/test";

import { endedWhen } from "./EndedRunRow";

describe("endedWhen", () => {
  // witness: apps/web/src/components/ask/EndedRunRow.tsx | clockWords(at, "time", clock) → clockWords(at, "time", "12-hour")
  it("AK-ENDEDCLOCK: An ended run's time is said on the person's own clock, 12-hour or 24-hour as their setting says, and a run ended on an earlier day by its day; breaks: an ended run reads 3:05 PM to someone who chose 24-hour, or its time hides which day it ended.", () => {
    const at = new Date(2026, 11, 12, 15, 5).toISOString();
    const later = new Date(2026, 11, 12, 18, 0).getTime();
    const nextDay = new Date(2026, 11, 13, 9, 0).getTime();
    expect(endedWhen(at, later, "24-hour")).toBe("15:05");
    expect(endedWhen(at, later, "12-hour")).toBe("3:05 PM");
    expect(endedWhen(at, nextDay, "24-hour")).toBe("Dec 12");
  });
});
