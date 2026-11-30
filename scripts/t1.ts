#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- test runner CLI.
/**
 * T1: every unit's cases, whole, one `vp test run` per workspace package, one after another. The
 * gate and CI's `T1` job run it with `--budget` to enforce the child CPU-time limit. The units
 * come from `check-sentences.ts`; nothing selects them.
 *
 * `replay <base>` selects CI's unit files from `<base>..HEAD`. `replay-files <file>…` takes the
 * local gate's selection. Both run `witness-replay.ts` with a workload-based deadline.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { readUnits } from "./check-sentences.ts";
import { witnessOwners } from "./gate-input-scopes.ts";
import { t1CpuBudget } from "./lib/t1-budget.ts";
import { decodeVitestReport, selectReplays } from "./witness-replay.ts";

/** T1's child CPU-time budget in seconds; raising it is the owner's decision. */
const cpuBudgetSeconds = 90;

/** Unit files changed in `paths`, or holding a witness whose owner is in `paths`. */
export function unitReplaySelection(root: string, paths: ReadonlyArray<string>): string[] {
  const changed = new Set(paths);
  const owners = witnessOwners(root);
  return readUnits(root)
    .flatMap((unit) => unit.files)
    .filter(
      (file) =>
        changed.has(file) || [...(owners.get(file) ?? [])].some((owner) => changed.has(owner)),
    );
}

/** The nearest directory above `file` holding a `package.json`, repository-relative. */
function packageOf(root: string, file: string): string {
  let directory = NodePath.posix.dirname(file);
  while (directory !== "." && !NodeFS.existsSync(NodePath.join(root, directory, "package.json")))
    directory = NodePath.posix.dirname(directory);
  return directory;
}

/** Runs every unit file and collects each package's test and timing results. */
function runUnits(root: string) {
  const packages = new Map<string, string[]>();
  for (const file of readUnits(root).flatMap((unit) => unit.files)) {
    const pkg = packageOf(root, file);
    packages.set(pkg, [...(packages.get(pkg) ?? []), NodePath.posix.relative(pkg, file)]);
  }
  const timings: string[] = [];
  if (!packages.size) return { cases: 0, green: true, timings };
  const reports = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t1-"));
  let cases = 0;
  let green = true;
  try {
    for (const [index, [pkg, files]] of [...packages]
      .toSorted(([a], [b]) => a.localeCompare(b))
      .entries()) {
      const report = NodePath.join(reports, `${index}.json`);
      const timing = NodePath.join(reports, `${index}.time`);
      const packageRoot = NodePath.join(root, pkg);
      const config = NodeFS.existsSync(NodePath.join(packageRoot, "vite.config.ts"))
        ? []
        : ["--config", NodePath.relative(packageRoot, NodePath.join(root, "vite.config.ts"))];
      const run = NodeChildProcess.spawnSync(
        "/usr/bin/time",
        [
          "-p",
          "-o",
          timing,
          "vp",
          "test",
          "run",
          ...files,
          ...config,
          "--reporter=default",
          "--reporter=json",
          `--outputFile.json=${report}`,
        ],
        { cwd: NodePath.join(root, pkg), stdio: "inherit" },
      );
      if (run.error || !NodeFS.existsSync(timing))
        throw new Error(`T1 ${pkg}: ${run.error?.message ?? "time wrote no report"}`);
      timings.push(NodeFS.readFileSync(timing, "utf8"));
      if (run.status !== 0) green = false;
      if (!NodeFS.existsSync(report)) {
        console.error(`T1 ${pkg}: Vitest wrote no report`);
        green = false;
        continue;
      }
      cases += decodeVitestReport(
        JSON.parse(NodeFS.readFileSync(report, "utf8")),
      ).testResults.reduce((sum, file) => sum + file.assertionResults.length, 0);
    }
  } finally {
    NodeFS.rmSync(reports, { recursive: true, force: true });
  }
  return { cases, green, timings };
}

/** The diff `<base>..HEAD`'s unit replay; CI's checkout holds only the two commits, so no merge-base. */
function replayChanged(root: string, base: string): number {
  const diff = NodeChildProcess.spawnSync(
    "git",
    ["diff", "--name-only", "--no-renames", "-z", base, "HEAD"],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (diff.status !== 0) {
    console.error(diff.stderr || diff.error?.message || `git diff ${base} HEAD failed`);
    return 1;
  }
  return replayFiles(root, unitReplaySelection(root, diff.stdout.split("\0").filter(Boolean)));
}

function replayFiles(root: string, files: string[]): number {
  if (!files.length) {
    console.log("T1 replay: no unit file selected");
    return 0;
  }
  const witnesses = selectReplays(root, undefined, files).length;
  // Allow a minute for the unmutated run and two seconds per witness for serial mutations.
  const seconds = 60 + 2 * witnesses;
  console.log(`T1 replay: ${witnesses} witnesses, ${seconds} s budget`);
  const result = NodeChildProcess.spawnSync("node", ["scripts/witness-replay.ts", ...files], {
    cwd: root,
    stdio: "inherit",
    timeout: seconds * 1000,
  });
  if (result.error) console.error(`T1 replay: ${result.error.message}`);
  return result.status ?? 1;
}

if (import.meta.main) {
  // Give all test subprocesses the same time zone in the landing gate and in CI.
  process.env.TZ = "UTC";
  const root = NodePath.resolve(import.meta.dirname, "..");
  const args = process.argv.slice(2);
  if (args[0] === "replay" && args.length === 2) process.exit(replayChanged(root, args[1]!));
  if (args[0] === "replay-files" && args.length > 1) process.exit(replayFiles(root, args.slice(1)));
  if (args.length > 1 || (args.length === 1 && args[0] !== "--budget")) {
    console.error(
      "Usage: node scripts/t1.ts [--budget] | replay <base sha> | replay-files <file>…",
    );
    process.exit(1);
  }
  const started = process.hrtime.bigint();
  const { cases, green, timings } = runUnits(root);
  const wallSeconds = Number(process.hrtime.bigint() - started) / 1e9;
  const { cpuSeconds, overBudget } = t1CpuBudget(timings, cpuBudgetSeconds);
  console.log(
    `T1 ${cases} cases cpu ${cpuSeconds.toFixed(2)} s wall ${wallSeconds.toFixed(1)} s (budget ${cpuBudgetSeconds} CPU-s)`,
  );
  const over = args[0] === "--budget" && overBudget;
  if (over) console.error("T1 over budget");
  process.exit(green && !over ? 0 : 1);
}
