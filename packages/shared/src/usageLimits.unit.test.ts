import { expect, it } from "vite-plus/test";

import { usageLimitedUntil } from "./usageLimits.ts";

const now = Date.parse("2026-12-12T10:00:00.000Z");
const window = (id: string, usedPercent: number, resetsAt?: string) => ({
  id,
  kind: "weekly" as const,
  label: id,
  usedPercent,
  ...(resetsAt === undefined ? {} : { resetsAt }),
});

// witness: packages/shared/src/usageLimits.ts |     if (window.usedPercent < 100 || resetsAt === null || resetsAt <= now) continue; →     if (resetsAt === null || resetsAt <= now) continue;
it("SH-LIMITEDUNTIL: An agent's account is at its usage limit until the latest reset among the windows it used up, and not at all while every window has room or a used-up one already reset; breaks: an agent with room reads limited, or Claude out of its weekly usage reads available", () => {
  const checkedAt = "2026-12-12T09:00:00.000Z";
  const limited = (windows: ReturnType<typeof window>[]) =>
    usageLimitedUntil({ checkedAt, windows }, now);
  expect([
    limited([
      window("five_hour", 100, "2026-12-12T14:00:00.000Z"),
      window("seven_day", 100, "2026-12-16T01:59:59.643Z"),
    ]),
    limited([window("seven_day", 28, "2026-12-16T01:59:59.643Z")]),
    limited([window("five_hour", 100, "2026-12-12T09:30:00.000Z")]),
    usageLimitedUntil(undefined, now),
  ]).toEqual(["2026-12-16T01:59:59.643Z", null, null, null]);
});

// witness: packages/shared/src/usageLimits.ts |   if (said !== undefined) { →   if (said !== undefined && said !== null) {
it("SH-PROVIDERWORD: The provider's own word on admission decides before its windows: an account it said takes work (extra usage, credits, a recovered window) is never at its limit though a window reads 100 %, one it said refuses work is at its limit until the time it gave while that is ahead, and only where it said neither do the used-up windows decide; breaks: a Claude account on extra usage or a Codex account with credits reads Used up and Go on with another agent skips it", () => {
  const checkedAt = "2026-12-12T09:00:00.000Z";
  const full = [window("five_hour", 100, "2026-12-12T14:00:00.000Z")];
  const roomy = [window("five_hour", 40, "2026-12-12T14:00:00.000Z")];
  const limited = (windows: ReturnType<typeof window>[], refusedUntil?: string | null) =>
    usageLimitedUntil(
      { checkedAt, windows, ...(refusedUntil === undefined ? {} : { refusedUntil }) },
      now,
    );
  expect({
    takesWorkPastFull: limited(full, null),
    refusedWithRoom: limited(roomy, "2026-12-12T11:30:00.000Z"),
    refusalPassed: limited(full, "2026-12-12T09:30:00.000Z"),
    noWord: limited(full),
  }).toEqual({
    takesWorkPastFull: null,
    refusedWithRoom: "2026-12-12T11:30:00.000Z",
    refusalPassed: null,
    noWord: "2026-12-12T14:00:00.000Z",
  });
});
