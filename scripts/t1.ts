#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- test runner CLI.
/**
 * T1: every unit's cases, whole, one Vitest run per workspace package, the packages at once so the
 * longest package sets the wall time. It reports the workers' CPU and its wall time and gates on
 * neither: on a shared runner they measure the runner. The units come from `check-sentences.ts`;
 * nothing selects them.
 *
 * `units <file>…` runs T1's cases of the given unit files the same way: a
 * whole's part checks the units its items touch (`gate-changed.ts --item`); its landing runs T1 whole.
 *
 * `replay <base> [<file>…]` replays the witnesses of the cases new or changed against `<base>` and
 * those whose owner changed, in the named unit files or, with none named, in the unit files
 * `<base>..HEAD` selects (CI) (docs/internals/testing.md). Both modes hand their CPU seconds to the
 * gate's checks log (`reportStageCpu`).
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import type {} from "vite-plus/test/config";
import { readUnits } from "./check-sentences.ts";
import { witnessOwners } from "./gate-input-scopes.ts";
import { packageWorkerShares, testWorkerBudget } from "./lib/test-worker-budget.ts";
import { reportStageCpu, workerCpuMicroseconds } from "./lib/worker-cpu.ts";
import { decodeVitestReport } from "./witness-replay.ts";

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

/** One package's Vitest run; its output is printed whole once it ends, so packages never interleave. */
function runPackageProcess(packageRoot: string, args: ReadonlyArray<string>, timing: string) {
  return new Promise<{ status: number | null; error?: Error }>((resolve) => {
    const child = NodeChildProcess.spawn(process.execPath, [import.meta.filename, ...args], {
      cwd: packageRoot,
      // The package's share is passed as an argument; Vitest would let this variable override it.
      env: { ...process.env, MATE_T1_CPU_REPORT: timing, VITEST_MAX_WORKERS: undefined },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const output: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => output.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => output.push(chunk));
    child.once("error", (error) => resolve({ status: null, error }));
    child.once("close", (status) => {
      process.stdout.write(Buffer.concat(output));
      resolve({ status });
    });
  });
}

/** Runs the unit files, every one by default, and collects each package's test and timing results. */
async function runUnits(root: string, unitFiles = readUnits(root).flatMap((unit) => unit.files)) {
  const packages = new Map<string, string[]>();
  for (const file of unitFiles) {
    const pkg = packageOf(root, file);
    packages.set(pkg, [...(packages.get(pkg) ?? []), NodePath.posix.relative(pkg, file)]);
  }
  const timings: string[] = [];
  if (!packages.size) return { cases: 0, green: true, timings };
  const reports = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t1-"));
  let cases = 0;
  let green = true;
  const ordered = [...packages].toSorted(([a], [b]) => a.localeCompare(b));
  // The packages run at once, so they share this run's workers instead of each taking the host's:
  // the gate's admitted workers, or the host's when T1 runs alone.
  const shares = packageWorkerShares(
    ordered.map(([, files]) => files.length),
    process.env.VITEST_MAX_WORKERS
      ? Number(process.env.VITEST_MAX_WORKERS)
      : testWorkerBudget("1", NodeOS.availableParallelism())!,
  );
  try {
    const runs = await Promise.all(
      ordered.map(async ([pkg, files], index) => {
        const report = NodePath.join(reports, `${index}.json`);
        const timing = NodePath.join(reports, `${index}.cpu`);
        const packageRoot = NodePath.join(root, pkg);
        const packageConfig = NodePath.join(packageRoot, "vite.config.ts");
        const config = NodeFS.existsSync(packageConfig)
          ? packageConfig
          : NodePath.join(root, "vite.config.ts");
        const run = await runPackageProcess(
          packageRoot,
          ["run-package", config, report, String(shares[index]), ...files],
          timing,
        );
        return { pkg, report, timing, run };
      }),
    );
    for (const { pkg, report, timing, run } of runs) {
      if (run.error) throw new Error(`T1 ${pkg}: ${run.error.message}`);
      if (run.status !== 0) green = false;
      if (NodeFS.existsSync(timing)) timings.push(NodeFS.readFileSync(timing, "utf8"));
      else if (run.status === 0) throw new Error(`T1 ${pkg}: Vitest workers wrote no CPU report`);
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

async function runPackage(
  root: string,
  config: string,
  report: string,
  maxWorkers: number,
  files: string[],
) {
  // Resolve from the package under test, as vp does, so its tests share the runner's Vitest instance.
  const resolve = NodeModule.createRequire(NodePath.join(process.cwd(), "package.json")).resolve;
  const { startVitest }: typeof import("vite-plus/test/node") = await import(
    NodeURL.pathToFileURL(resolve("vite-plus/test/node")).href
  );
  await startVitest(
    files,
    {
      config,
      watch: false,
      reporters: ["default", "json"],
      outputFile: { json: report },
    },
    {
      // Vite overrides reach the nested projects. Each fork reports its own process CPU.
      test: {
        pool: "forks",
        maxWorkers,
        environment: NodePath.join(root, "scripts/t1-worker-environment.ts"),
      },
    },
  );
}

/** The unit files `<base>..HEAD` selects; CI's checkout holds the base, so no working tree. */
function changedUnitFiles(root: string, base: string): string[] | undefined {
  const diff = NodeChildProcess.spawnSync(
    "git",
    ["diff", "--name-only", "--no-renames", "-z", base, "HEAD"],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (diff.status === 0) return unitReplaySelection(root, diff.stdout.split("\0").filter(Boolean));
  console.error(diff.stderr || diff.error?.message || `git diff ${base} HEAD failed`);
  return undefined;
}

/** Replays the changed cases' and changed owners' witnesses of `files` against `base`. */
function replay(root: string, base: string, files: ReadonlyArray<string> | undefined): number {
  if (files === undefined) return 1;
  if (!files.length) {
    console.log("T1 replay: no unit file selected");
    return 0;
  }
  const result = NodeChildProcess.spawnSync(
    "node",
    ["scripts/witness-replay.ts", "--changed", base, ...files],
    { cwd: root, stdio: "inherit" },
  );
  if (result.error) console.error(`T1 replay: ${result.error.message}`);
  if (result.signal)
    console.error(`T1 replay: witness replay was killed by ${result.signal} before its summary`);
  return result.status ?? 1;
}

if (import.meta.main) {
  // Give all test subprocesses the same time zone in the landing gate and in CI.
  process.env.TZ = "UTC";
  const root = NodePath.resolve(import.meta.dirname, "..");
  const args = process.argv.slice(2);
  if (args[0] === "run-package" && args.length > 4) {
    await runPackage(root, args[1]!, args[2]!, Number(args[3]), args.slice(4));
  } else {
    if (args[0] === "replay" && args.length > 1) {
      const base = args[1]!;
      const files = args.length > 2 ? args.slice(2) : changedUnitFiles(root, base);
      process.exit(replay(root, base, files));
    }
    const selected = args[0] === "units" && args.length > 1 ? args.slice(1) : undefined;
    if (!selected && args.length > 0) {
      console.error("Usage: node scripts/t1.ts [units <file>… | replay <base> [<file>…]]");
      process.exit(1);
    }
    const started = process.hrtime.bigint();
    const { cases, green, timings } = await runUnits(root, selected);
    const wallSeconds = Number(process.hrtime.bigint() - started) / 1e9;
    const cpuSeconds = workerCpuMicroseconds(timings) / 1e6;
    reportStageCpu(cpuSeconds);
    console.log(
      `T1 ${cases} cases worker CPU (user + sys) ${cpuSeconds.toFixed(2)} s wall ${wallSeconds.toFixed(1)} s${selected ? ` (${selected.length} unit files)` : ""}`,
    );
    process.exit(green ? 0 : 1);
  }
}
