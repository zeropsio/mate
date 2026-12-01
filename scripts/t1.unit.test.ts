import { expect, it } from "vite-plus/test";
import { t1CpuBudget } from "./lib/t1-budget.ts";

// witness: scripts/lib/t1-budget.ts | user + system → user
it("GA13: T1 budgets the total Vitest worker user and system time across packages", () => {
  const typicalRun = ["20000000 1000000\n22000000 2000000\n", "1750000 0\n"];
  const healthyRuns = [
    { reports: ["39430000 0\n"], cpuSeconds: 39.43 },
    { reports: typicalRun, cpuSeconds: 46.75 },
    { reports: ["48960000 0\n"], cpuSeconds: 48.96 },
    { reports: ["65310000 0\n"], cpuSeconds: 65.31 },
    { reports: ["90000000 0\n"], cpuSeconds: 90 },
  ];
  for (const { reports, cpuSeconds } of healthyRuns) {
    expect(t1CpuBudget(reports, 90)).toEqual({ cpuSeconds, overBudget: false });
  }
  expect(t1CpuBudget([...typicalRun, ...typicalRun], 90)).toEqual({
    cpuSeconds: 93.5,
    overBudget: true,
  });
});
