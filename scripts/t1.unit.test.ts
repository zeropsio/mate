// @effect-diagnostics nodeBuiltinImport:off -- the replay mutates an owner in a temporary root.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";
import { replayWitnesses, type StageRun, type VitestReport } from "./witness-replay.ts";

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
      { report: report("passed"), errors: [] },
      { report: report("pending"), errors: [crash] },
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
