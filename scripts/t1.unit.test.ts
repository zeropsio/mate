import { expect, it } from "vite-plus/test";
import { t1CpuBudget } from "./lib/t1-budget.ts";

// witness: scripts/lib/t1-budget.ts | user + system → user
it("GA13: T1 budgets the total child user and system time across packages", () => {
  const timings = ["real 54.00\nuser 39.25\nsys 4.75\n", "real 52.00\nuser 40.20\nsys 5.80\n"];
  expect(t1CpuBudget(timings, 90)).toEqual({ cpuSeconds: 90, overBudget: false });
  expect(t1CpuBudget([...timings, "real 1.00\nuser 0.00\nsys 0.01\n"], 90)).toEqual({
    cpuSeconds: 90.01,
    overBudget: true,
  });
});
