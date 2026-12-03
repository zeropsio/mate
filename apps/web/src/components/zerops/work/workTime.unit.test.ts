import { expect, it } from "vite-plus/test";

import { formatWorkTime, shortAge, workElapsed } from "./workTime";

const now = new Date(2026, 11, 3, 10, 0).getTime();

// witness: apps/web/src/components/zerops/work/workTime.ts | return days < 8 ? `${days}d` : workDay.format(from); → return `${days}d`;
it("WK+1: The Work row uses an age until day eight, then shows the date", () => {
  expect(shortAge(new Date(2026, 10, 26, 10).toISOString(), now)).toBe("7d");
  expect(shortAge(new Date(2026, 10, 25, 10).toISOString(), now)).toBe("25 Nov");
});

// witness: apps/web/src/components/zerops/work/workTime.ts | return `${day.format(date)}, ${time}`; → return time;
it("WK+2: The Work moment identifies the day for an older event", () => {
  expect(formatWorkTime(new Date(2026, 11, 3, 8, 23).toISOString(), now)).toBe("08:23");
  expect(formatWorkTime(new Date(2026, 11, 1, 19, 44).toISOString(), now)).toBe("1 Dec, 19:44");
});

// witness: apps/web/src/components/zerops/work/workTime.ts | return seconds % 60 === 0 ? `${minutes}m` : `${minutes}m ${seconds % 60}s`; → return `${minutes}m`;
it("WK+3: Activity elapsed keeps the seconds from the activity's own start", () => {
  expect(workElapsed(new Date(now - 14_000).toISOString(), now)).toBe("14s");
  expect(workElapsed(new Date(now - 80_000).toISOString(), now)).toBe("1m 20s");
});
