#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off globalJsonInEffect:off globalTimers:off -- host witness replay.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { collectTestCases } from "./check-sentences.ts";
import {
  buildGateGraph,
  changedPaths,
  comparisonBase,
  type GatePackage,
  type GateStage,
  selectGateSteps,
  stageEnvironment,
  testStages,
  workspacePackages,
} from "./gate-changed.ts";
import { parseWitness } from "./gate-input-scopes.ts";
import { gateLogDirectory, removeGateLogs } from "./gate-log.ts";
import { laptopRunWorkers } from "./lib/test-worker-budget.ts";
import { reportStageCpu, workerCpuMicroseconds } from "./lib/worker-cpu.ts";

const usage =
  "Usage: node scripts/witness-replay.ts [--changed <base>] [--overlap] [<test file>…]\n" +
  "Applies each witness's replacement to its owner, runs the test file, restores the owner and passes\n" +
  "only when the witnessed case fails with an assertion error and passes unmutated. --changed replays\n" +
  "the cases new or changed against <base> and the witnesses whose mutated owner lines changed.\n" +
  "--overlap also prints the other cases the mutation kills, one JSON line each; named unit files\n" +
  "are compared with each other only.";

/** One witness line on one case: the case that must die of the line's mutation. */
export interface Replay {
  readonly file: string;
  readonly line: number;
  readonly titles: ReadonlyArray<string>;
  readonly witness: string;
}

/**
 * The cases of a test file whose witness line, title or own text (title to the end of its call)
 * differs from every case at the base. With no base every witnessed case counts.
 */
export function witnessedCases(file: string, source: string, baseSource?: string): Replay[] {
  const keyed = (text: string) =>
    collectTestCases(text, file)
      .filter((testCase) => !testCase.suite)
      .flatMap((testCase) =>
        testCase.witnesses.map((witness) => ({
          testCase,
          witness,
          key: JSON.stringify([
            testCase.titles[0],
            witness,
            text.slice(testCase.titleStart, testCase.end),
          ]),
        })),
      );
  const before = new Set(baseSource === undefined ? [] : keyed(baseSource).map(({ key }) => key));
  return keyed(source)
    .filter(({ key }) => !before.has(key))
    .map(({ testCase, witness }) => ({
      file,
      line: testCase.line,
      titles: testCase.titles,
      witness,
    }));
}

export interface VitestCase {
  readonly title: string;
  readonly fullName: string;
  readonly status: string;
  readonly failureMessages: ReadonlyArray<string>;
  readonly location?: { readonly line: number };
}

export interface VitestFile {
  readonly name: string;
  readonly status: string;
  readonly message: string;
  readonly assertionResults: ReadonlyArray<VitestCase>;
}

/** The part of Vitest's JSON reporter output the replay reads. */
export interface VitestReport {
  readonly testResults: ReadonlyArray<VitestFile>;
}

const object = (value: unknown, at: string): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error(`Vitest JSON report: ${at} is not an object`);
  return value as Record<string, unknown>;
};
const text = (value: unknown, at: string): string => {
  if (typeof value !== "string") throw new Error(`Vitest JSON report: ${at} is not a string`);
  return value;
};
const list = (value: unknown, at: string): unknown[] => {
  if (!Array.isArray(value)) throw new Error(`Vitest JSON report: ${at} is not an array`);
  return value;
};

export function decodeVitestReport(value: unknown): VitestReport {
  return {
    testResults: list(object(value, "report").testResults, "testResults").map((entry, index) => {
      const file = object(entry, `testResults[${index}]`);
      const at = `testResults[${index}]`;
      return {
        name: text(file.name, `${at}.name`),
        status: text(file.status, `${at}.status`),
        message: text(file.message, `${at}.message`),
        assertionResults: list(file.assertionResults, `${at}.assertionResults`).map(
          (result, position) => {
            const item = object(result, `${at}.assertionResults[${position}]`);
            const where = `${at}.assertionResults[${position}]`;
            const location =
              item.location === undefined || item.location === null
                ? undefined
                : object(item.location, `${where}.location`);
            if (location && typeof location.line !== "number")
              throw new Error(`Vitest JSON report: ${where}.location.line is not a number`);
            return {
              title: text(item.title, `${where}.title`),
              fullName: text(item.fullName, `${where}.fullName`),
              status: text(item.status, `${where}.status`),
              failureMessages: list(item.failureMessages, `${where}.failureMessages`).map(
                (message, offset) => text(message, `${where}.failureMessages[${offset}]`),
              ),
              ...(location ? { location: { line: location.line as number } } : {}),
            };
          },
        ),
      };
    }),
  };
}

type Outcome =
  | { readonly kind: "passed" }
  | { readonly kind: "assertion" | "error" | "collection" | "missing"; readonly message: string };

// oxlint-disable-next-line eslint/no-control-regex -- Terminal colour contains ESC.
const plain = (message: string) => message.replace(/\u001b\[[\d;]*m/gu, "").trim();
const firstLine = (message: string) => plain(message).split("\n")[0]!;
// Chai, node:assert and @effect/vitest's assert all throw it; it.effect rethrows it unwrapped.
const assertionFailure = (message: string) => /^AssertionError\b/u.test(plain(message));

const fileResult = (report: VitestReport, file: string) =>
  report.testResults.find((result) => result.name.replaceAll("\\", "/").endsWith(`/${file}`));

const ofCase = (results: ReadonlyArray<VitestCase>, replay: Replay) =>
  results.filter(
    (result) => result.location?.line === replay.line || replay.titles.includes(result.title),
  );

function outcome(run: StageRun | undefined, replay: Replay): Outcome {
  const seen = observed(run, replay);
  // A dead worker leaves its case pending; the run's unhandled errors say why.
  return seen.kind === "passed" || seen.kind === "assertion" || !run?.errors.length
    ? seen
    : { kind: seen.kind, message: `${seen.message}; ${run.errors.join("; ")}` };
}

function observed(run: StageRun | undefined, replay: Replay): Outcome {
  const report = run?.report;
  if (!report) return { kind: "collection", message: "Vitest wrote no report" };
  const file = fileResult(report, replay.file);
  const results = ofCase(file?.assertionResults ?? [], replay);
  if (!results.length)
    return file?.message
      ? { kind: "collection", message: firstLine(file.message) }
      : { kind: "missing", message: "has no result for the case" };
  const failed = results.filter((result) => result.status === "failed");
  if (!failed.length)
    return results.some((result) => result.status === "passed")
      ? { kind: "passed" }
      : { kind: "missing", message: `reports the case ${results[0]!.status}` };
  const messages = failed.flatMap((result) => result.failureMessages.map(plain));
  const assertion = messages.find(assertionFailure);
  return assertion
    ? { kind: "assertion", message: firstLine(assertion) }
    : { kind: "error", message: firstLine(messages[0] ?? "failed without a message") };
}

/**
 * One test stage's Vitest JSON report (undefined when Vitest wrote none) and the run's unhandled
 * errors (a worker that died is one). Its time is no input: a verdict read from time would judge
 * the machine's load. The one exception is a mutated run past its hung bound.
 */
export interface StageRun {
  readonly report: VitestReport | undefined;
  readonly errors: ReadonlyArray<string>;
}

/**
 * How long a test file's mutated run may take before the replay ends it as hung: five times the
 * same file's unmutated run, plus ten seconds. The mutated run does the unmutated run's work with
 * one line changed, on the same machine under the same load, so a mutant that still finishes takes
 * about as long; the ten seconds cover a run of milliseconds, whose fork start and transform vary
 * by more than five times. Vitest's case timeout cannot end a mutant that blocks a fork's event
 * loop, and nothing else would. A hung run is not witnessed: a witness proves itself by failing an
 * assertion, and a hang is none. Its miss: a mutant that would have failed on an assertion after
 * the bound reads as hung, and its author picks a witness that fails within it.
 */
export const hungBoundMs = (unmutatedMs: number) => 5 * unmutatedMs + 10_000;

/** A mutated file's run: what Vitest reported, or the bound the replay ended it at. */
export type MutatedRun = StageRun | { readonly hungPastMs: number };

export type Verdict =
  | { readonly witnessed: true }
  | { readonly witnessed: false; readonly reason: string };

/**
 * Witnessed only when the case passes unmutated and its mutation fails it on an assertion.
 */
export function judge(
  replay: Replay,
  baseline: StageRun | undefined,
  mutated: MutatedRun | undefined,
): Verdict {
  const before = outcome(baseline, replay);
  if (before.kind !== "passed")
    return { witnessed: false, reason: `the unmutated run fails: ${before.message}` };
  if (mutated && "hungPastMs" in mutated)
    return {
      witnessed: false,
      reason: `the mutation hangs its file's run, ended past ${mutated.hungPastMs / 1000} s, which is no assertion`,
    };
  const after = outcome(mutated, replay);
  if (after.kind === "assertion") return { witnessed: true };
  if (after.kind === "passed")
    return { witnessed: false, reason: "the case stays green under the mutation" };
  return {
    witnessed: false,
    reason: `the mutation causes ${after.kind === "collection" ? "a collection or import error" : "no assertion failure"}: ${after.message}`,
  };
}

/** Runs one test stage with Vitest's JSON reporter. */
export type Runner = (stage: GateStage) => Promise<StageRun>;

/** The wall clock a replay bounds its mutated runs by; a test drives a virtual one. */
export interface ReplayClock {
  readonly now: () => number;
  /** Calls `expire` once `ms` have passed, unless the returned stop is called first. */
  readonly after: (ms: number, expire: () => void) => () => void;
}

export const wallClock: ReplayClock = {
  now: () => performance.now(),
  after: (ms, expire) => {
    const timer = setTimeout(expire, ms);
    return () => clearTimeout(timer);
  },
};

export interface ReplayOptions {
  readonly workspace: ReadonlyArray<GatePackage>;
  readonly run: Runner;
  /** Ends the run in flight, its forks included; that run then settles. */
  readonly end: () => void;
  readonly clock: ReplayClock;
  /** Told of each write to an owner, before the next run reads it. */
  readonly changed: (absolutePath: string) => void;
  /** The other test files to run under each owner's mutation, for overlap reporting. */
  readonly overlap?: (owner: string) => ReadonlyArray<string>;
  readonly print: (line: Record<string, unknown>) => void;
}

/** Owners currently holding a mutation, by absolute path, so a signal can restore them. */
const mutatedOwners = new Map<string, Buffer>();

// Stage both writes beside the owner so readers can only see a complete version.
function replaceOwner(path: string, write: (temporary: string) => void): void {
  const directory = NodeFS.mkdtempSync(NodePath.join(NodePath.dirname(path), ".witness-"));
  try {
    const temporary = NodePath.join(directory, NodePath.basename(path));
    write(temporary);
    NodeFS.chmodSync(temporary, NodeFS.statSync(path).mode);
    NodeFS.renameSync(temporary, path);
  } finally {
    NodeFS.rmSync(directory, { recursive: true, force: true });
  }
}

function restoreOwner(path: string, original: Buffer): void {
  try {
    replaceOwner(path, (absolute) => {
      NodeFS.writeFileSync(absolute, original);
    });
    mutatedOwners.delete(path);
  } catch (error) {
    throw new Error(`Failed to restore witness owner ${path}`, { cause: error });
  }
}

interface UnmutatedRun {
  readonly run: StageRun | undefined;
  readonly wallMs: number;
}

async function runUnmutated(
  files: ReadonlyArray<string>,
  options: ReplayOptions,
): Promise<Map<string, UnmutatedRun>> {
  const runs = new Map<string, UnmutatedRun>();
  for (const file of files) {
    const [stage] = testStages([file], options.workspace);
    const started = options.clock.now();
    const run = stage ? await options.run(stage) : undefined;
    runs.set(file, { run, wallMs: options.clock.now() - started });
  }
  return runs;
}

// The bound's timer starts with each file's mutated run and stops when the run settles; when it
// expires first, it ends the run and the file's cases are not witnessed.
async function runMutated(
  files: ReadonlyArray<string>,
  options: ReplayOptions,
  unmutated: ReadonlyMap<string, UnmutatedRun>,
): Promise<Map<string, MutatedRun | undefined>> {
  const runs = new Map<string, MutatedRun | undefined>();
  for (const file of files) {
    const [stage] = testStages([file], options.workspace);
    if (!stage) {
      runs.set(file, undefined);
      continue;
    }
    let hung = false;
    const bound = hungBoundMs(unmutated.get(file)?.wallMs ?? 0);
    const stop = options.clock.after(bound, () => {
      hung = true;
      options.end();
    });
    try {
      const run = await options.run(stage);
      runs.set(file, hung ? { hungPastMs: bound } : run);
    } finally {
      stop();
    }
  }
  return runs;
}

interface Job {
  readonly owner: string;
  readonly old: string;
  readonly next: string;
  readonly replays: Replay[];
  files: string[];
}

/** Replays every witness; resolves to whether each replayed case was witnessed. */
export async function replayWitnesses(
  root: string,
  replays: ReadonlyArray<Replay>,
  options: ReplayOptions,
): Promise<boolean> {
  let witnessedAll = true;
  const fail = (replay: Replay, reason: string, durationMs = 0) => {
    witnessedAll = false;
    options.print({
      file: replay.file,
      line: replay.line,
      title: replay.titles[0],
      witness: replay.witness,
      witnessed: false,
      reason,
      durationMs,
    });
  };
  // One mutation per owner and witness line serves every case that carries the line.
  const jobs = new Map<string, Job>();
  for (const replay of replays) {
    const witness = parseWitness(replay.witness);
    if (!witness || witness.owner.startsWith("/") || witness.owner.split("/").includes("..")) {
      fail(replay, "is not `<owner path> | <old> → <new>` inside the repository");
      continue;
    }
    const key = JSON.stringify([witness.owner, witness.old, witness.next]);
    const job = jobs.get(key) ?? { ...witness, replays: [], files: [] };
    job.replays.push(replay);
    jobs.set(key, job);
  }
  for (const job of jobs.values())
    job.files = [
      ...new Set([
        ...job.replays.map((replay) => replay.file),
        ...(options.overlap?.(job.owner) ?? []),
      ]),
    ].sort();
  const allFiles = [...new Set([...jobs.values()].flatMap((job) => job.files))].sort();
  if (!allFiles.length) return witnessedAll;
  const baseline = await runUnmutated(allFiles, options);
  const replay = async (job: Job) => {
    const replayFiles = new Set(job.replays.map((replay) => replay.file));
    const files = options.overlap ? job.files : job.files.filter((file) => replayFiles.has(file));
    let absolute: string;
    const started = options.clock.now();
    let original: Buffer;
    try {
      absolute = NodeFS.realpathSync(NodePath.join(root, job.owner));
      original = NodeFS.readFileSync(absolute);
    } catch {
      for (const replay of job.replays) fail(replay, `names a missing owner ${job.owner}`);
      return;
    }
    const source = original.toString("utf8");
    const at = job.old ? source.indexOf(job.old) : -1;
    if (at < 0 || source.indexOf(job.old, at + 1) >= 0) {
      for (const replay of job.replays)
        fail(replay, `old text does not occur exactly once in ${job.owner}`);
      return;
    }
    let mutated: Map<string, MutatedRun | undefined>;
    mutatedOwners.set(absolute, original);
    try {
      replaceOwner(absolute, (temporary) =>
        NodeFS.writeFileSync(
          temporary,
          source.slice(0, at) + job.next + source.slice(at + job.old.length),
        ),
      );
      options.changed(absolute);
      if (options.overlap)
        for (const replay of job.replays)
          options.print({
            progress: "replaying",
            file: replay.file,
            line: replay.line,
            witness: replay.witness,
          });
      mutated = await runMutated(files, options, baseline);
    } finally {
      restoreOwner(absolute, original);
      options.changed(absolute);
    }
    const durationMs = Math.round(options.clock.now() - started);
    for (const replay of job.replays) {
      const verdict = judge(replay, baseline.get(replay.file)?.run, mutated.get(replay.file));
      if (verdict.witnessed)
        options.print({
          file: replay.file,
          line: replay.line,
          title: replay.titles[0],
          witness: replay.witness,
          witnessed: true,
          durationMs,
        });
      else fail(replay, verdict.reason, durationMs);
    }
    if (!options.overlap) return;
    for (const file of job.files) {
      const before = baseline.get(file)?.run?.report;
      const run = mutated.get(file);
      const after = run && "hungPastMs" in run ? undefined : run?.report;
      for (const result of after ? (fileResult(after, file)?.assertionResults ?? []) : []) {
        if (result.status !== "failed") continue;
        if (job.replays.some((replay) => replay.file === file && ofCase([result], replay).length))
          continue;
        const prior = before
          ? fileResult(before, file)?.assertionResults.find(
              (candidate) => candidate.fullName === result.fullName,
            )
          : undefined;
        if (prior?.status !== "passed") continue;
        options.print({
          overlap: `${job.owner} | ${job.old} → ${job.next}`,
          file,
          line: result.location?.line,
          title: result.fullName,
          assertion: result.failureMessages.some(assertionFailure),
        });
      }
    }
  };
  // One at a time: a mutation is on disk, and each package's Vitest runs one set at a time.
  for (const job of jobs.values()) await replay(job);
  return witnessedAll;
}

/**
 * Whether the owner lines holding a witness's `<old>` differ from every stretch of the owner at the
 * base: the mutated code itself is new or edited. A change elsewhere in the owner leaves the
 * witness's verdict, and `check-sentences.ts` holds that `<old>` still occurs once.
 */
export function witnessedLinesChanged(owner: string, baseOwner: string | undefined, old: string) {
  if (baseOwner === undefined) return true;
  const at = owner.indexOf(old);
  if (at < 0) return true;
  const end = owner.indexOf("\n", at + old.length);
  return !baseOwner.includes(
    owner.slice(owner.lastIndexOf("\n", at) + 1, end < 0 ? undefined : end),
  );
}

/**
 * The replays a CLI invocation names. Without a base: every witness of the files. With a base: in
 * each file (the changed test files when none is named), the cases `witnessedCases` finds changed
 * and the witnesses whose mutated owner lines changed (`witnessedLinesChanged`); any other case
 * keeps its verdict.
 */
export function selectReplays(
  root: string,
  base: string | undefined,
  files: ReadonlyArray<string>,
): Replay[] {
  for (const file of files)
    if (!NodeFS.existsSync(NodePath.join(root, file)))
      throw new Error(`Missing test file: ${file}`);
  const read = (file: string) => NodeFS.readFileSync(NodePath.join(root, file), "utf8");
  if (base === undefined) return files.flatMap((file) => witnessedCases(file, read(file)));
  const ancestor = comparisonBase(root, base);
  const changed = new Set(changedPaths(root, ancestor));
  const atBase = (file: string) => {
    const shown = NodeChildProcess.spawnSync("git", ["show", `${ancestor}:${file}`], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    return shown.status === 0 ? shown.stdout : undefined;
  };
  const owners = new Map<string, boolean>();
  const lines = (witness: string) => {
    const parsed = parseWitness(witness);
    if (!parsed || !changed.has(parsed.owner)) return false;
    const key = JSON.stringify([parsed.owner, parsed.old]);
    let result = owners.get(key);
    if (result === undefined) {
      const path = NodePath.join(root, parsed.owner);
      result =
        !NodeFS.existsSync(path) ||
        witnessedLinesChanged(NodeFS.readFileSync(path, "utf8"), atBase(parsed.owner), parsed.old);
      owners.set(key, result);
    }
    return result;
  };
  const scope = files.length
    ? files
    : [...changed].filter(
        (path) => /\.test\.tsx?$/u.test(path) && NodeFS.existsSync(NodePath.join(root, path)),
      );
  return scope.flatMap((file) => {
    const source = read(file);
    const fresh = changed.has(file) ? witnessedCases(file, source, atBase(file)) : [];
    const same = (a: Replay, b: Replay) => a.line === b.line && a.witness === b.witness;
    const owned = witnessedCases(file, source).filter(
      (replay) => lines(replay.witness) && !fresh.some((candidate) => same(candidate, replay)),
    );
    return [...fresh, ...owned];
  });
}

/** An unhandled error's message with its causes', e.g. a pool error caused by a worker's signal. */
function errorChain(error: unknown): string {
  const messages: string[] = [];
  const seen = new Set<unknown>();
  for (let at = error; at !== undefined && at !== null && !seen.has(at);) {
    seen.add(at);
    const { message, cause } = at as { message?: unknown; cause?: unknown };
    messages.push(typeof message === "string" ? firstLine(message) : String(at));
    at = cause;
  }
  return messages.join(": ");
}

/**
 * Runs stages on one Vitest per package, started once: starting it was nearly all of a replay's
 * time. `changed` drops an owner's transform from every Vitest whenever the owner is written, so
 * a run sees exactly the owner on disk.
 */
async function vitestRunner(root: string, logs: string) {
  const { createVitest } = await import("vite-plus/test/node");
  // Each fork appends its CPU here, as in T1; forks inherit the variable when they start.
  const cpuReport = NodePath.join(logs, "worker-cpu");
  process.env.MATE_T1_CPU_REPORT = cpuReport;
  let workerCpuMs = 0;
  type Session = {
    readonly vitest: Awaited<ReturnType<typeof createVitest>>;
    readonly outputFile: string;
    readonly log: NodeFS.WriteStream;
  };
  const sessions = new Map<string, Session>();
  const session = async (stage: GateStage, cwd: string): Promise<Session> => {
    const known = sessions.get(cwd);
    if (known) return known;
    const outputFile = NodePath.join(logs, `${sessions.size + 1}.json`);
    const log = NodeFS.createWriteStream(NodePath.join(logs, `${sessions.size + 1}.log`), {
      mode: 0o600,
    });
    const vitest = await createVitest(
      "test",
      {
        root: cwd,
        watch: false,
        reporters: ["json"],
        outputFile,
        includeTaskLocation: true,
        ...(stage.args.includes("--fileParallelism") ? { fileParallelism: true } : {}),
      },
      // T1's pool and worker environment, reaching nested projects too. Worker threads would
      // share this process: a native addon a unit loads crashes it when its thread exits (SIGSEGV
      // on Linux), and the replay dies before it can name a witness.
      {
        test: {
          pool: "forks",
          maxWorkers: laptopRunWorkers,
          environment: NodePath.join(root, "scripts/t1-worker-environment.ts"),
        },
      },
      { stdout: log, stderr: log },
    );
    await vitest.init();
    const created = { vitest, outputFile, log };
    sessions.set(cwd, created);
    return created;
  };
  let inFlight: Session["vitest"] | undefined;
  const isTestFile = (arg: string) => /\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(arg);
  const run: Runner = async (stage) => {
    const cwd = NodePath.join(root, stage.cwd ?? ".");
    // A package's config and its workers read the directory and environment `vp test` gives them.
    process.chdir(cwd);
    Object.assign(process.env, stageEnvironment(root, stage));
    const { vitest, outputFile } = await session(stage, cwd);
    const files = new Set(
      stage.args.filter(isTestFile).map((arg) => NodeFS.realpathSync(NodePath.resolve(cwd, arg))),
    );
    const specifications = (await vitest.globTestSpecifications([...files])).filter((spec) =>
      files.has(spec.moduleId),
    );
    NodeFS.rmSync(outputFile, { force: true });
    NodeFS.rmSync(cpuReport, { force: true });
    inFlight = vitest;
    const { unhandledErrors } = await vitest
      .runTestSpecifications(specifications, false)
      .finally(() => (inFlight = undefined));
    // A fork writes its CPU in its environment's teardown, which runs when the pool stops it after
    // the file finished; the run resolves without awaiting that stop. Cancelling the finished run
    // awaits every fork's stop, so the report holds every fork's line before it is read. Vitest
    // types a custom reason as uninhabitable; the forks pool ignores the reason.
    const reason = "witness replay reads the forks' CPU";
    await vitest.cancelCurrentRun(reason as Parameters<typeof vitest.cancelCurrentRun>[0]);
    const workerCpu = NodeFS.existsSync(cpuReport) ? NodeFS.readFileSync(cpuReport, "utf8") : "";
    if (workerCpu) workerCpuMs += workerCpuMicroseconds([workerCpu]) / 1000;
    return {
      report: NodeFS.existsSync(outputFile)
        ? decodeVitestReport(JSON.parse(NodeFS.readFileSync(outputFile, "utf8")))
        : undefined,
      errors: unhandledErrors.map(errorChain),
    };
  };
  return {
    run,
    // A fork whose event loop a mutant blocks never answers Vitest's cancel, so its stop never
    // ends. A cancel while one is under way forces it: Vitest stops each fork without waiting for
    // its answer, by SIGTERM and SIGKILL after half a second, and the run settles.
    end: () => {
      const vitest = inFlight;
      if (!vitest) return;
      const reason = "witness replay ends a hung mutant" as Parameters<
        typeof vitest.cancelCurrentRun
      >[0];
      void Promise.all([vitest.cancelCurrentRun(reason), vitest.cancelCurrentRun(reason)]);
    },
    /** User and system CPU of every fork so far. */
    workerCpuMs: () => workerCpuMs,
    changed: (absolutePath: string) => {
      for (const { vitest } of sessions.values()) vitest.invalidateFile(absolutePath);
    },
    close: async () => {
      for (const { vitest, log } of sessions.values()) {
        await vitest.close();
        await new Promise((resolve) => log.end(resolve));
      }
    },
  };
}

if (import.meta.main) {
  const root = NodePath.resolve(import.meta.dirname, "..");
  const args = process.argv.slice(2);
  let base: string | undefined;
  let overlap = false;
  const files: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (arg === "--changed") {
      base = args[++index];
      if (!base || base.startsWith("--")) throw new Error("--changed needs a git ref");
    } else if (arg === "--overlap") overlap = true;
    else if (arg === "--help" || arg.startsWith("--")) {
      console.log(usage);
      process.exit(arg === "--help" ? 0 : 1);
    } else files.push(arg);
  }
  if (base === undefined && !files.length) {
    console.error(usage);
    process.exit(1);
  }
  process.once("exit", () => {
    for (const [path, original] of mutatedOwners) {
      try {
        restoreOwner(path, original);
      } catch (error) {
        console.error(error);
        process.exitCode = 1;
      }
    }
  });
  for (const [signal, status] of [
    ["SIGINT", 130],
    ["SIGTERM", 143],
  ] as const)
    process.on(signal, () => process.exit(status));
  const replays = selectReplays(root, base, files);
  if (!replays.length) {
    console.log("witness replay · 0 cases · no new or changed witnesses");
    process.exit(0);
  }
  const unitOverlap =
    overlap && files.length > 0 && files.every((file) => file.endsWith(".unit.test.ts"));
  const related =
    overlap && !unitOverlap
      ? buildGateGraph(
          root,
          new Map(),
          replays.flatMap((replay) => parseWitness(replay.witness)?.owner ?? []),
        )
      : undefined;
  const logs = gateLogDirectory("witness-replay");
  const started = Date.now();
  let failed = 0;
  const runner = await vitestRunner(root, logs);
  const witnessed = await replayWitnesses(root, replays, {
    workspace: related?.workspace ?? workspacePackages(root),
    run: runner.run,
    end: runner.end,
    clock: wallClock,
    changed: runner.changed,
    ...(overlap
      ? {
          overlap: (owner: string) =>
            related
              ? selectGateSteps(related, {
                  comparison: "HEAD",
                  existing: [owner],
                  paths: [owner],
                  tests: true,
                }).ownedUnits
              : files,
        }
      : {}),
    print: (line) => {
      if (line.witnessed === false) failed++;
      console.log(JSON.stringify(line));
    },
  });
  await runner.close();
  // Printed and logged, never a verdict: on a shared machine the time measures the machine.
  const own = process.cpuUsage();
  const cpuSeconds = ((own.user + own.system) / 1000 + runner.workerCpuMs()) / 1000;
  reportStageCpu(cpuSeconds);
  console.log(
    `witness replay · ${replays.length} cases · ${failed} not witnessed · CPU (user + sys) ${cpuSeconds.toFixed(2)} s · ${((Date.now() - started) / 1000).toFixed(2)}s wall`,
  );
  if (witnessed) removeGateLogs(logs);
  else console.error(`Vitest logs and JSON reports: ${logs}`);
  process.exit(witnessed ? 0 : 1);
}
