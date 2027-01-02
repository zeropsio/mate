#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalConsole:off -- test runner CLI.
/**
 * T1: every unit's cases, whole, one Vitest run per workspace package, the packages at once so the
 * longest package sets the wall time. It reports the workers' CPU and its wall time and gates on
 * neither: on a shared runner they measure the runner. The units come from `check-sentences.ts`;
 * nothing selects them.
 *
 * `units <file>…` runs T1's cases of the given unit files the same way: a
 * whole's part checks the units its items touch (`gate-changed.ts --item`); CI on main runs T1 whole.
 * On a builder's machine a unit file that passed on the same content is not run again
 * (`lib/unit-memory.ts`).
 *
 * `replay <base> [<file>…]` replays the witnesses of the cases new or changed against `<base>` and
 * those whose owner changed, in the named unit files or, with none named, in the unit files
 * `<base>..HEAD` selects (CI) (docs/internals/testing.md).
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import type {} from "vite-plus/test/config";
import { admittedUnit, readUnits } from "./check-sentences.ts";
import { comparisonBase } from "./gate-changed.ts";
import { witnessOwners } from "./gate-input-scopes.ts";
import { packageWorkerShares, testWorkerBudget } from "./lib/test-worker-budget.ts";
import { openUnitMemory, type UnitRunEvidence, checkMemoryDirectory } from "./lib/unit-memory.ts";
import type { UnitRead } from "./lib/unit-reads.ts";
import { workerCpuMicroseconds } from "./lib/worker-cpu.ts";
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
function runPackageProcess(
  packageRoot: string,
  args: ReadonlyArray<string>,
  timing: string,
  reads: string | undefined,
) {
  return new Promise<{ status: number | null; error?: Error }>((resolve) => {
    const child = NodeChildProcess.spawn(process.execPath, [import.meta.filename, ...args], {
      cwd: packageRoot,
      // The package's share is passed as an argument; Vitest would let this variable override it.
      env: {
        ...process.env,
        MATE_T1_CPU_REPORT: timing,
        MATE_T1_READS: reads,
        VITEST_MAX_WORKERS: undefined,
      },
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

export function packageUnitFiles(root: string, unitFiles: ReadonlyArray<string>) {
  const packages = new Map<string, Set<string>>();
  for (const file of unitFiles) {
    const pkg = packageOf(root, file);
    const files = packages.get(pkg) ?? new Set<string>();
    files.add(NodePath.resolve(root, file));
    packages.set(pkg, files);
  }
  return packages;
}

/**
 * Runs the unit files, every one by default, and collects each package's test and timing results,
 * and with `observed` what each unit loaded and read.
 */
async function runUnits(
  root: string,
  unitFiles = readUnits(root).flatMap((unit) => unit.files),
  observed = false,
) {
  const packages = packageUnitFiles(root, unitFiles);
  const timings: string[] = [];
  const evidence: UnitRunEvidence[] = [];
  if (!packages.size) return { cases: 0, green: true, timings, evidence };
  const reports = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t1-"));
  let cases = 0;
  let green = true;
  const ordered = [...packages].toSorted(([a], [b]) => a.localeCompare(b));
  // The packages run at once, so they share the host's workers instead of each taking them all.
  const shares = packageWorkerShares(
    ordered.map(([, files]) => files.size),
    testWorkerBudget("1", NodeOS.availableParallelism())!,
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
        const reads = observed ? NodePath.join(reports, `${index}.reads`) : undefined;
        const run = await runPackageProcess(
          packageRoot,
          ["run-package", config, report, String(shares[index]), ...files],
          timing,
          reads,
        );
        return { pkg, files, report, timing, reads, run };
      }),
    );
    for (const { pkg, files, report, timing, reads, run } of runs) {
      if (run.error) throw new Error(`T1 ${pkg}: ${run.error.message}`);
      if (run.status !== 0) green = false;
      if (NodeFS.existsSync(timing)) timings.push(NodeFS.readFileSync(timing, "utf8"));
      else if (
        run.status === 0 &&
        // A unit that names its own environment runs in no worker that reports.
        [...files].some(
          (file) => !NodeFS.readFileSync(file, "utf8").includes("@vitest-environment"),
        )
      )
        throw new Error(`T1 ${pkg}: Vitest workers wrote no CPU report`);
      if (!NodeFS.existsSync(report)) {
        console.error(`T1 ${pkg}: Vitest wrote no report`);
        green = false;
        continue;
      }
      const decoded = decodeVitestReport(JSON.parse(NodeFS.readFileSync(report, "utf8")));
      const reported = new Set(decoded.testResults.map((file) => file.name));
      const missing = files.difference(reported);
      const extra = reported.difference(files);
      if (missing.size || extra.size) {
        for (const file of missing) console.error(`T1 ${pkg}: Vitest omitted ${file}`);
        for (const file of extra) console.error(`T1 ${pkg}: Vitest ran an unselected file ${file}`);
        green = false;
        continue;
      }
      cases += decoded.testResults.reduce((sum, file) => sum + file.assertionResults.length, 0);
      if (reads && NodeFS.existsSync(reads) && NodeFS.existsSync(`${reads}.loads`))
        evidence.push({
          report: {
            testResults: decoded.testResults.map((file) => ({
              ...file,
              name: NodePath.relative(root, file.name),
            })),
          },
          ...(JSON.parse(NodeFS.readFileSync(`${reads}.loads`, "utf8")) as Pick<
            UnitRunEvidence,
            "loads" | "harness"
          >),
          reads: NodeFS.readFileSync(reads, "utf8")
            .split("\n")
            .filter(Boolean)
            .map((line) => JSON.parse(line) as UnitRead),
        });
    }
  } finally {
    NodeFS.rmSync(reports, { recursive: true, force: true });
  }
  return { cases, green, timings, evidence };
}

/**
 * The unit files Vitest would run beside `selected`: its filter takes every file whose path in the
 * package contains a selected one's, a full path too.
 */
export function unitNamesakes(
  packageRoot: string,
  selected: ReadonlyArray<string>,
  units: ReadonlyArray<string>,
): string[] {
  const within = (file: string) => NodePath.relative(packageRoot, file);
  const asked = new Set(selected.map(within));
  return units
    .map(within)
    .filter((unit) => !asked.has(unit) && [...asked].some((file) => unit.includes(file)));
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
  const reads = process.env.MATE_T1_READS;
  const units = readUnits(root).flatMap((unit) =>
    unit.files.map((file) => NodePath.resolve(root, file)),
  );
  const vitest = await startVitest(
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
        exclude: unitNamesakes(process.cwd(), files, units),
        ...(reads && {
          execArgv: ["--import", NodePath.join(root, "scripts/lib/unit-reads-preload.ts")],
        }),
        maxWorkers,
        environment: NodePath.join(root, "scripts/t1-worker-environment.ts"),
      },
    },
  );
  // An unhandled error belongs to no unit, so the run then proves nothing of any.
  if (!reads || vitest.state.getUnhandledErrors().length) return;
  const mine = (file: string | null | undefined) =>
    file?.startsWith(`${root}/`) && !file.includes("/node_modules/")
      ? [NodePath.relative(root, file)]
      : [];
  const graphs = vitest.projects.flatMap(({ vite }) =>
    Object.values(vite.environments).map(({ name, moduleGraph }) => ({ name, moduleGraph })),
  );
  const loadedFrom = (file: string): string[] =>
    graphs.flatMap(({ moduleGraph }) => {
      const visited = new Set(moduleGraph.getModulesByFile(file));
      for (const module of visited) for (const next of module.importedModules) visited.add(next);
      return [...visited].flatMap((module) => mine(module.file));
    });
  const harness = [
    config,
    ...vitest.projects.flatMap(({ vite, config: project }) => [
      ...vite.config.configFileDependencies,
      ...[project.setupFiles, project.globalSetup].flat(),
    ]),
  ];
  const loads = files.map((unit) => {
    const loaded = new Set(loadedFrom(unit));
    // The manifest and the TypeScript config of each package it loads say which files those are.
    const places = new Set<string>();
    for (const module of loaded)
      for (
        let place = NodePath.dirname(module);
        place !== "." && !places.has(place);
        place = NodePath.dirname(place)
      )
        places.add(place);
    const manifests = [...places].flatMap((place) =>
      ["package.json", "tsconfig.json"].map((name) => `${place}/${name}`),
    );
    return [
      NodePath.relative(root, unit),
      [
        ...loaded,
        ...manifests.filter((path) => NodeFS.existsSync(NodePath.join(root, path))),
      ].sort(),
    ] as const;
  });
  const imported = new Set(loads.flatMap(([, loaded]) => loaded));
  NodeFS.writeFileSync(
    `${reads}.loads`,
    JSON.stringify({
      loads: Object.fromEntries(loads),
      harness: [
        ...new Set([
          ...["package.json", "tsconfig.json"].map((file) =>
            NodePath.relative(root, NodePath.resolve(file)),
          ),
          ...harness.flatMap((file) => [...mine(file), ...loadedFrom(file)]),
          // Vitest's own graph holds the environment and global setup; a module no import leads to
          // came through a computed import(), whose unit is not known.
          ...graphs.flatMap(({ name, moduleGraph }) =>
            [...moduleGraph.idToModuleMap.values()]
              .flatMap((module) => mine(module.file))
              .filter((file) => name === "__vitest__" || !imported.has(file)),
          ),
        ]),
      ].sort(),
    } satisfies Pick<UnitRunEvidence, "loads" | "harness">),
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
  const admitted = admittedOf(root, files);
  if (!admitted.length) return 1;
  const result = NodeChildProcess.spawnSync(
    "node",
    ["scripts/witness-replay.ts", "--changed", base, ...admitted],
    { cwd: root, stdio: "inherit" },
  );
  if (result.error) console.error(`T1 replay: ${result.error.message}`);
  if (result.signal)
    console.error(`T1 replay: witness replay was killed by ${result.signal} before its summary`);
  return admitted.length < files.length ? 1 : (result.status ?? 1);
}

/** The files T1 may run; the refused ones are named. */
function admittedOf(root: string, files: ReadonlyArray<string>): string[] {
  const refused = new Set(files.filter((file) => !admittedUnit(root, file)));
  for (const file of refused)
    console.error(`T1 does not run ${file}: node scripts/check-sentences.ts refuses it`);
  return files.filter((file) => !refused.has(file));
}

if (import.meta.main) {
  // Give all test subprocesses the same time zone on the laptop and in CI.
  process.env.TZ = "UTC";
  const root = NodePath.resolve(import.meta.dirname, "..");
  const args = process.argv.slice(2);
  if (args[0] === "run-package" && args.length > 4) {
    await runPackage(root, args[1]!, args[2]!, Number(args[3]), args.slice(4));
  } else {
    if (args[0] === "replay" && args.length > 1) {
      const base = args.length > 2 ? args[1]! : comparisonBase(root, args[1]!);
      const files = args.length > 2 ? args.slice(2) : changedUnitFiles(root, base);
      process.exit(replay(root, base, files));
    }
    const named = args[0] === "units" && args.length > 1 ? args.slice(1) : undefined;
    const selected = named && admittedOf(root, named);
    if (!named && args.length > 0) {
      console.error("Usage: node scripts/t1.ts [units <file>… | replay <base> [<file>…]]");
      process.exit(1);
    }
    // CI has none of the agent session a builder starts this from, nor the directory of its shell.
    for (const name of Object.keys(process.env))
      if (/^(?:CLAUDE|(?:OLD)?PWD$)/u.test(name)) delete process.env[name];
    const started = process.hrtime.bigint();
    const startedAt = Date.now();
    const directory = selected && checkMemoryDirectory("unit-memory");
    const memory = directory === undefined ? undefined : openUnitMemory(root, directory);
    const files = memory?.unanswered(selected!) ?? selected;
    const { cases, green, timings, evidence } = await runUnits(root, files, memory !== undefined);
    if (evidence.length) memory!.keep(evidence, startedAt);
    const wallSeconds = Number(process.hrtime.bigint() - started) / 1e9;
    const cpuSeconds = workerCpuMicroseconds(timings) / 1e6;
    console.log(
      `T1 ${cases} cases worker CPU (user + sys) ${cpuSeconds.toFixed(2)} s wall ${wallSeconds.toFixed(1)} s${files ? ` (${files.length} unit files)` : ""}`,
    );
    if (selected && files!.length < selected.length)
      console.log(
        `T1 ${selected.length - files!.length} of ${selected.length} unit files passed before on the same content and did not run (MATE_CHECK_MEMORY=off runs them)`,
      );
    // Not process.exit(): it cuts what a pipe has not taken yet, a red's own words first.
    process.exitCode = green && selected?.length === named?.length ? 0 : 1;
  }
}
