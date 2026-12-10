// @effect-diagnostics nodeBuiltinImport:off -- the replay mutates an owner in a temporary root.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";
import { t1CpuBudget } from "./lib/t1-budget.ts";
import { replayAllowanceFailure } from "./lib/witness-allowance.ts";
import { replayWitnesses, type StageRun, type VitestReport } from "./witness-replay.ts";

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
it("GA18: A witness replay exhausts its file allowance only when the file exceeds its CPU budget, twice its unmutated CPU and never under half a CPU-second per witness; breaks: a few milliseconds of noise mark a tiny file's witnesses not witnessed", () => {
  const unmutated = { cpuMs: 1000, wallMs: 1100 };
  const withinBudget = { cpuMs: 1900, wallMs: 1900 + 210 }; // A 210 ms wait uses no CPU.
  expect(replayAllowanceFailure(unmutated, 1, withinBudget)).toBeUndefined();
  expect(replayAllowanceFailure(unmutated, 1, { cpuMs: 2100, wallMs: 2100 })).toBeDefined();
  const tiny = { cpuMs: 20, wallMs: 30 };
  expect(replayAllowanceFailure(tiny, 1, { cpuMs: 90, wallMs: 90 })).toBeUndefined();
  expect(replayAllowanceFailure(tiny, 1, { cpuMs: 600, wallMs: 600 })).toBeDefined();
});

// witness: scripts/witness-replay.ts | `${seen.message}; ${run.errors.join("; ")}` → seen.message
it("GA34: A witness replay whose test worker dies names the witness, its case and the worker's signal; breaks: CI's replay ends red without naming a witness or why", async () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "witness-crash-"));
  try {
    NodeFS.writeFileSync(NodePath.join(root, "limit.ts"), "export const limit = 1;\n");
    const file = "limit.unit.test.ts";
    const title = "LM1: The limit is one";
    const witness = "limit.ts | limit = 1 → limit = 2";
    // Vitest's JSON for a fork killed mid-file: the file passes and its case stays pending.
    const report = (status: string): VitestReport => ({
      testResults: [
        {
          name: NodePath.join(root, file),
          status: "passed",
          message: "",
          assertionResults: [
            { title, fullName: title, status, failureMessages: [], location: { line: 3 } },
          ],
        },
      ],
    });
    const crash =
      "[vitest-pool]: Worker forks emitted error.: Worker exited unexpectedly with signal SIGSEGV during started state while running test file limit.unit.test.ts";
    const runs: StageRun[] = [
      { report: report("passed"), errors: [], workerCpuMs: 1000 },
      { report: report("pending"), errors: [crash], workerCpuMs: 0 },
    ];
    const printed: Array<Record<string, unknown>> = [];
    const witnessed = await replayWitnesses(root, [{ file, line: 3, titles: [title], witness }], {
      workspace: [],
      run: async () => runs.shift()!,
      changed: () => {},
      print: (line) => printed.push(line),
    });
    expect(witnessed).toBe(false);
    expect(printed).toEqual([
      expect.objectContaining({
        file,
        line: 3,
        title,
        witness,
        witnessed: false,
        reason: expect.stringContaining("Worker exited unexpectedly with signal SIGSEGV"),
      }),
    ]);
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});
