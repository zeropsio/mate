import { expect, it } from "vite-plus/test";
import { t1CpuBudget } from "./lib/t1-budget.ts";
import { replayAllowanceFailure } from "./lib/witness-allowance.ts";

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

// witness: scripts/lib/witness-allowance.ts | if (used.cpuMs <= limitMs) → if (used.wallMs <= limitMs)
it("GA18: A witness replay exhausts its file allowance only when the file exceeds its CPU budget", () => {
  const unmutated = { cpuMs: 50, wallMs: 100 };
  const withinBudget = { cpuMs: 90, wallMs: 90 + 210 }; // A 210 ms wait uses no CPU.
  expect(replayAllowanceFailure(unmutated, 1, withinBudget)).toBeUndefined();
  expect(replayAllowanceFailure(unmutated, 1, { cpuMs: 110, wallMs: 110 })).toBeDefined();
});
