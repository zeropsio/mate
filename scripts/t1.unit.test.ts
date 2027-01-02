// @effect-diagnostics nodeBuiltinImport:off -- the replay mutates an owner in a temporary root.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";
import { admittedUnit } from "./check-sentences.ts";
import { packageWorkerShares } from "./lib/test-worker-budget.ts";
import { packageUnitFiles, unitNamesakes } from "./t1.ts";
import { replayWitnesses, wallClock, type StageRun, type VitestReport } from "./witness-replay.ts";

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
      end: () => {},
      clock: wallClock,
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

interface HungRow {
  readonly unmutatedMs: number;
  readonly mutantMs: number;
  readonly mutant: "green" | "red" | "ended";
  readonly verdict: Record<string, unknown>;
}

/** Replays one witness on a virtual clock: each run moves it by its duration, firing each timer due on the way. */
async function replayOnClock(row: HungRow) {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "witness-hung-"));
  try {
    NodeFS.writeFileSync(NodePath.join(root, "limit.ts"), "export const limit = 1;\n");
    const file = "limit.unit.test.ts";
    const title = "LM1: The limit is one";
    const report = (status: string, failureMessages: string[] = []): StageRun => ({
      report: {
        testResults: [
          {
            name: NodePath.join(root, file),
            status: "passed",
            message: "",
            assertionResults: [
              { title, fullName: title, status, failureMessages, location: { line: 3 } },
            ],
          },
        ],
      },
      errors: [],
    });
    const outcomes = {
      green: report("passed"),
      red: report("failed", ["AssertionError: expected 2 to be 1"]),
      // A fork the replay ended mid-file leaves its case pending.
      ended: report("pending"),
    };
    let now = 0;
    let ends = 0;
    const timers = new Set<{ readonly at: number; readonly expire: () => void }>();
    const runs = [
      { ms: row.unmutatedMs, run: outcomes.green },
      { ms: row.mutantMs, run: outcomes[row.mutant] },
    ];
    const printed: Array<Record<string, unknown>> = [];
    await replayWitnesses(
      root,
      [{ file, line: 3, titles: [title], witness: "limit.ts | limit = 1 → limit = 2" }],
      {
        workspace: [],
        run: async () => {
          const step = runs.shift()!;
          const settles = now + step.ms;
          const first = [...timers]
            .filter((timer) => timer.at <= settles)
            .toSorted((a, b) => a.at - b.at)[0];
          if (first) {
            timers.delete(first);
            now = first.at;
            first.expire();
          } else now = settles;
          return step.run;
        },
        end: () => ends++,
        clock: {
          now: () => now,
          after: (ms, expire) => {
            const timer = { at: now + ms, expire };
            timers.add(timer);
            return () => timers.delete(timer);
          },
        },
        changed: () => {},
        print: (line) => printed.push(line),
      },
    );
    return { printed, ends };
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
}

const expectReplayed = async (table: ReadonlyArray<HungRow>) => {
  for (const row of table) {
    const { printed, ends } = await replayOnClock(row);
    expect({ row, printed, ends }).toEqual({
      row,
      printed: [expect.objectContaining(row.verdict)],
      ends: row.mutant === "ended" ? 1 : 0,
    });
  }
};

// witness: scripts/witness-replay.ts | runs.set(file, hung ? { hungPastMs: bound } : run); → runs.set(file, run);
it("GA-REPLAY-HUNG: A mutated run the replay ended at its bound leaves its case not witnessed, named as a hang past that bound; breaks: a hang reads as a case with no result, and its author cannot tell a stalled mutant from a missing case", async () => {
  await expectReplayed([
    {
      unmutatedMs: 1_000,
      mutantMs: Infinity,
      mutant: "ended",
      verdict: {
        witnessed: false,
        reason: "the mutation hangs its file's run, ended past 15 s, which is no assertion",
        durationMs: 15_000,
      },
    },
    {
      unmutatedMs: 0,
      mutantMs: Infinity,
      mutant: "ended",
      verdict: {
        witnessed: false,
        reason: "the mutation hangs its file's run, ended past 10 s, which is no assertion",
        durationMs: 10_000,
      },
    },
  ]);
});

// witness: scripts/witness-replay.ts | 5 * unmutatedMs + 10_000 → 10_000
it("GA-REPLAY-BOUND: A mutated run is ended only past five times its file's unmutated run plus ten seconds, and one that settles within keeps its own outcome; breaks: a slow mutant is cut short and its real outcome lost", async () => {
  await expectReplayed([
    {
      unmutatedMs: 1_000,
      mutantMs: 14_900,
      mutant: "green",
      verdict: { witnessed: false, durationMs: 14_900 },
    },
    {
      unmutatedMs: 2_000,
      mutantMs: 19_000,
      mutant: "red",
      verdict: { witnessed: true, durationMs: 19_000 },
    },
    {
      unmutatedMs: 2_000,
      mutantMs: 21_000,
      mutant: "ended",
      verdict: {
        witnessed: false,
        reason: "the mutation hangs its file's run, ended past 20 s, which is no assertion",
        durationMs: 20_000,
      },
    },
  ]);
});
// witness: scripts/t1.ts | files.add(NodePath.resolve(root, file)); → files.add(NodePath.posix.relative(pkg, file));
it("GA-UNIT-FILES: T1 passes full paths so selecting one unit leaves out a file whose name ends with the same text", () => {
  const root = NodePath.resolve(import.meta.dirname, "..");
  const owner = "scripts/owner-map.unit.test.ts";
  const check = "scripts/check-owner-map.unit.test.ts";
  for (const selected of [[owner], [check], [owner, check]]) {
    expect(packageUnitFiles(root, selected).get("scripts")).toEqual(
      new Set(selected.map((file) => NodePath.join(root, file))),
    );
  }
});

// witness: scripts/t1.ts | unit.includes(file)) → unit === file)
it("GA-UNIT-NAMESAKES: A selected unit leaves out the one whose name ends with its name, in its own folder or below it, and both run where both are selected; breaks: a gate ends red for a unit nobody selected", () => {
  const units = ["owner-map", "check-owner-map", "lib/owner-map", "other"].map(
    (name) => `/repo/scripts/${name}.unit.test.ts`,
  );
  const [owner, check, nested] = units;
  expect(unitNamesakes("/repo/scripts", [owner!], units)).toEqual([
    "check-owner-map.unit.test.ts",
    "lib/owner-map.unit.test.ts",
  ]);
  expect(unitNamesakes("/repo/scripts", [check!], units)).toEqual([]);
  expect(unitNamesakes("/repo/scripts", [owner!, check!, nested!], units)).toEqual([]);
});

// witness: scripts/lib/test-worker-budget.ts | Math.max(1, Math.min(count, Math.floor((workers * count) / total))), → workers,
it("GA-WORKER-SHARES: The packages one T1 run tests at once share its workers by their file counts, each at least one and never more than its files; breaks: every package's Vitest sizes its pool to the whole host and one run starts several hosts' workers", () => {
  expect(packageWorkerShares([270, 146, 125, 18, 5, 2], 17)).toEqual([8, 4, 3, 1, 1, 1]);
  expect(packageWorkerShares([3], 17)).toEqual([3]);
  expect(packageWorkerShares([40, 40], 17)).toEqual([8, 8]);
});

// witness: scripts/check-sentences.ts | parseSync(file, source)).length === 0; → parseSync(file, source)).length >= 0;
it("GA-REFUSED: A unit file that imports a module which starts programs is refused before it runs; breaks: a run of the reached units starts a shell on the builder's machine", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "unit-admission-"));
  try {
    const write = (name: string, text: string) =>
      NodeFS.writeFileSync(NodePath.join(root, name), text);
    write("plain.unit.test.ts", "export {};\n");
    write("spawns.unit.test.ts", 'import "node:child_process";\n');
    expect(admittedUnit(root, "plain.unit.test.ts")).toBe(true);
    expect(admittedUnit(root, "spawns.unit.test.ts")).toBe(false);
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});
