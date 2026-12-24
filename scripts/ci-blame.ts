// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- CI selection reports its committed decisions.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

// Full partition sizes stay fixed when a blame run selects only one shard.
export const blameMatrices = {
  check_kit: [1, 2, 3].map((shard) => ({ shard, total: 3 })),
  test_scripts: [1].map((shard) => ({ shard, total: 1 })),
  test_client_runtime: [1].map((shard) => ({ shard, total: 1 })),
  test_web: [1, 2, 3].map((shard) => ({ shard, total: 3 })),
  test_server: [1, 2, 3].map((shard) => ({ shard, total: 3 })),
};
const jobNames = {
  check: "Check",
  check_guards: "Check Guards",
  check_types: "Check Types",
  check_build: "Check Build",
  check_openings: "Check Openings",
  check_kit: "Check Kit",
  t1: "T1",
  test: "Test",
  test_packages: "Test Packages",
  test_scripts: "Test Scripts",
  test_client_runtime: "Test Client Runtime",
  test_web: "Test Web",
  test_server: "Test Server",
  changes: "Changes",
  release_smoke: "Release Smoke",
};
// The required jobs: Release Smoke's verdict demands `success` from each, and a release needs them green.
export const checkJobIds = [
  "check",
  "check_guards",
  "check_types",
  "check_build",
  "check_openings",
  "check_kit",
  "t1",
] as const;
const checkJobNames = checkJobIds.map((id) => jobNames[id]);

export interface WorkflowRun {
  readonly id: number;
  readonly path: string;
  readonly head_sha: string;
  readonly head_branch: string;
  readonly status: string;
}

interface WorkflowJob {
  readonly name: string;
  readonly conclusion: string | null;
}

/**
 * A release needs a completed run whose Release Smoke is green: it demands every job the run's own
 * workflow required, so a run older than a job is judged by the jobs it had. `checkJobNames` only
 * names what is red. The run's conclusion includes informative jobs.
 */
function ciRefusal(
  run: WorkflowRun,
  readJobs: () => ReadonlyArray<WorkflowJob>,
): string | undefined {
  if (run.status !== "completed") return `source ${run.head_sha} main CI is still ${run.status}`;
  const jobs = readJobs();
  if (jobs.some((job) => job.name === jobNames.release_smoke && job.conclusion === "success"))
    return undefined;
  const red = [...checkJobNames, jobNames.release_smoke].flatMap((name) => {
    // A split job runs as "Check Kit 1", "Check Kit 2" and so on.
    const parts = jobs.filter(
      (job) => job.name === name || /^ \d+$/u.test(job.name.replace(name, "")),
    );
    if (parts.length === 0) return [`${name} missing`];
    return parts
      .filter((job) => job.conclusion !== "success")
      .map((job) => `${job.name} ${job.conclusion ?? "missing"}`);
  });
  return `source ${run.head_sha} main CI has required jobs not green: ${red.join(", ")}`;
}

type GitHubApi = <T>(endpoint: string, jq?: string) => T;

export function githubApi(cwd?: string): GitHubApi {
  return <T>(endpoint: string, jq?: string): T =>
    JSON.parse(
      NodeChildProcess.execFileSync(
        process.env.MATE_GH || "gh",
        ["api", endpoint, ...(jq ? ["--jq", jq] : [])],
        { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
      ),
    ) as T;
}

const ciWorkflowPath = ".github/workflows/ci.yml";
const ciRunFields = "{id, path, head_branch, head_sha, status}";
const ciRunLimit = 300;
const ciRunPageSize = 100;

function isMainCiRun(run: WorkflowRun, sha: string): boolean {
  return run.path === ciWorkflowPath && run.head_branch === "main" && run.head_sha === sha;
}

/**
 * Automatic releases use the triggering run. Manual releases search the newest repository runs:
 * GitHub's workflow-, branch- and sha-filtered run lists lag minutes behind its unfiltered one.
 */
export function releaseVerdict(
  api: GitHubApi,
  repository: string,
  sha: string,
  runId?: string,
): { runId: number } | { refusal: string } {
  const actions = `repos/${repository}/actions`;
  let run: WorkflowRun | undefined;
  if (runId === undefined) {
    for (let page = 1; page <= ciRunLimit / ciRunPageSize; page++) {
      const { workflow_runs: runs } = api<{ workflow_runs: WorkflowRun[] }>(
        `${actions}/runs?per_page=${ciRunPageSize}&page=${page}`,
        `{workflow_runs: [.workflow_runs[] | ${ciRunFields}]}`,
      );
      run = runs.find((candidate) => isMainCiRun(candidate, sha));
      if (run || runs.length < ciRunPageSize) break;
    }
    if (!run) {
      return {
        refusal: `source ${sha} has no main CI run in the latest ${ciRunLimit} repository runs`,
      };
    }
  } else {
    if (!/^[1-9][0-9]*$/u.test(runId))
      throw new Error("--ci-run-id requires a GitHub Actions run ID");
    run = api<WorkflowRun>(`${actions}/runs/${runId}`, ciRunFields);
    if (!isMainCiRun(run, sha)) {
      return {
        refusal: `CI run ${run.id} does not match ${ciWorkflowPath} on main for source ${sha}`,
      };
    }
  }
  const jobsEndpoint = `${actions}/runs/${run.id}/jobs?per_page=100`;
  const refusal = ciRefusal(run, () =>
    api<WorkflowJob[]>(jobsEndpoint, "[.jobs[] | {name, conclusion}]"),
  );
  return refusal === undefined ? { runId: run.id } : { refusal };
}

/**
 * What a release started by the CI run `runId` of main commit `source` cuts: the newest of `newer`
 * (main's commits after `source`, newest first) whose own main CI is green by now, else `source`.
 * CI runs end out of order, and a waiting release run is replaced by whichever comes next, so the
 * run that stays must release what the replaced one would have.
 */
export function newestGreen(
  api: GitHubApi,
  repository: string,
  source: string,
  runId: string,
  newer: ReadonlyArray<string>,
): { source: string; runId: string } {
  const triggered = { source, runId };
  if (newer.length === 0) return triggered;
  const actions = `repos/${repository}/actions`;
  const runs: WorkflowRun[] = [];
  for (let page = 1; page <= ciRunLimit / ciRunPageSize; page++) {
    const read = api<{ workflow_runs: WorkflowRun[] }>(
      `${actions}/runs?per_page=${ciRunPageSize}&page=${page}`,
      `{workflow_runs: [.workflow_runs[] | ${ciRunFields}]}`,
    ).workflow_runs;
    runs.push(...read);
    if (read.length < ciRunPageSize || read.some((run) => String(run.id) === runId)) break;
  }
  for (const sha of newer) {
    // A commit may have several runs: one started by hand hides no green one.
    for (const run of runs) {
      if (run.status !== "completed" || !isMainCiRun(run, sha)) continue;
      const id = String(run.id);
      if ("runId" in releaseVerdict(api, repository, sha, id)) return { source: sha, runId: id };
    }
  }
  return triggered;
}

// Test suites run only when someone asks for them: a manual dispatch or a kh-bisect manifest.
const testJobIds = new Set([
  "test",
  "test_packages",
  "test_scripts",
  "test_client_runtime",
  "test_web",
  "test_server",
]);
type MatrixJob = keyof typeof blameMatrices;

export function blameSelection(ref: string, manifest: string | undefined) {
  const bisect = ref.startsWith("refs/heads/kh-bisect/");
  if (bisect && manifest === undefined) {
    throw new Error(
      "kh-bisect needs .ci-blame-jobs at the repository root, committed normally (git add, git commit; no --no-verify). " +
        'One job per line: a name such as "Test Web 1", the word "all" for every job, or an empty file for none.',
    );
  }
  const requested = new Set(
    manifest
      ?.split(/\r?\n/u)
      .map((name) => name.trim())
      .filter(Boolean),
  );
  const narrowed = bisect && !requested.has("all");
  const selected = new Set<string>();
  const matrices: Record<string, { include: Record<string, string | number>[] }> = {};
  for (const [job, name] of Object.entries(jobNames)) {
    if (!narrowed || requested.has(name)) selected.add(job);
  }
  for (const [job, rows] of Object.entries(blameMatrices)) {
    const name = jobNames[job as MatrixJob];
    const include = rows.filter((row) => {
      const context = `${name} ${row.shard}`;
      return !narrowed || requested.has(context);
    });
    matrices[job] = { include };
    if (include.length) selected.add(job);
  }
  if (narrowed) {
    // These are execution dependencies or summary contexts, not extra test suites.
    if (
      selected.has("test") &&
      !["test_packages", "test_scripts", "test_client_runtime"].some((job) => selected.has(job))
    ) {
      for (const job of ["test_packages", "test_scripts", "test_client_runtime"]) {
        selected.add(job);
        if (job in blameMatrices) matrices[job] = { include: blameMatrices[job as MatrixJob] };
      }
    }
    if (selected.has("release_smoke")) {
      for (const job of checkJobIds) {
        selected.add(job);
        if (job in blameMatrices) matrices[job] = { include: blameMatrices[job as MatrixJob] };
      }
    }
    if (checkJobIds.some((job) => selected.has(job))) {
      selected.add("changes");
    }
    if (requested.size && !selected.size)
      throw new Error("No known failed CI job in .ci-blame-jobs");
  }
  // T1 runs whole on every run: no narrowing drops it.
  selected.add("t1");
  return { narrowed, selected: [...selected], matrices };
}

/** The CI decisions travel together; later selection steps add their own input and decisions. */
export function ciSelectionManifest(
  ref: string,
  candidate: string | undefined,
  manifest: string | undefined,
  event: string,
) {
  const selection = blameSelection(ref, manifest);
  const testsRequested = event === "workflow_dispatch" || ref.startsWith("refs/heads/kh-bisect/");
  return {
    version: 1 as const,
    context: "ci" as const,
    candidate: candidate || null,
    ref,
    jobs: testsRequested
      ? selection.selected
      : selection.selected.filter((job) => !testJobIds.has(job)),
    blame: selection.narrowed,
    matrices: selection.matrices,
  };
}

export type CiSelectionManifest = ReturnType<typeof ciSelectionManifest>;

export function parseCiSelectionManifest(value: string, candidate?: string): CiSelectionManifest {
  const manifest: unknown = JSON.parse(value);
  if (
    !manifest ||
    typeof manifest !== "object" ||
    !("version" in manifest && manifest.version === 1) ||
    !("context" in manifest && manifest.context === "ci") ||
    !("ref" in manifest && typeof manifest.ref === "string") ||
    !(
      "candidate" in manifest &&
      (typeof manifest.candidate === "string" || manifest.candidate === null)
    ) ||
    (candidate !== undefined && manifest.candidate !== candidate) ||
    !(
      "jobs" in manifest &&
      Array.isArray(manifest.jobs) &&
      manifest.jobs.every((job) => typeof job === "string")
    ) ||
    !("blame" in manifest && typeof manifest.blame === "boolean") ||
    !("matrices" in manifest && typeof manifest.matrices === "object" && manifest.matrices !== null)
  )
    throw new Error("Invalid or mismatched CI selection manifest");
  return manifest as CiSelectionManifest;
}

/** The areas whose checks run only when a path in them changed. */
export function ciChangedAreas(paths: ReadonlyArray<string>, pullRequest: boolean) {
  return {
    resource_monitor:
      !pullRequest ||
      paths.some((path) =>
        /^native\/resource-monitor\/|^\.github\/workflows\/ci\.yml$/u.test(path),
      ),
  };
}

if (
  process.argv[1] &&
  NodePath.resolve(process.argv[1]) === NodeURL.fileURLToPath(import.meta.url)
) {
  if (process.argv[2] === "--areas") {
    const selection = parseCiSelectionManifest(
      process.env.MATE_CI_SELECTION ?? "",
      process.env.GITHUB_SHA,
    );
    const paths = NodeFS.readFileSync(0, "utf8").split("\n").filter(Boolean);
    const changes = ciChangedAreas(paths, Boolean(process.env.PR_NUMBER));
    const manifest = { ...selection, paths, changes };
    const outputs = Object.entries(changes).map(([area, selected]) => `${area}=${selected}`);
    console.log(`CI selection: ${JSON.stringify(manifest)}`);
    NodeFS.appendFileSync(process.env.GITHUB_OUTPUT!, outputs.join("\n") + "\n");
  } else if (process.argv[2] === "--release-verdict") {
    const repository = process.env.GITHUB_REPOSITORY;
    const sha = process.argv[3] ?? "";
    if (!/^[0-9a-f]{40}$/u.test(sha)) throw new Error(`--release-verdict needs a full sha: ${sha}`);
    if (!repository) throw new Error("--release-verdict needs GITHUB_REPOSITORY");
    const verdict = releaseVerdict(githubApi(), repository, sha);
    if ("refusal" in verdict) {
      console.error(verdict.refusal);
      process.exitCode = 1;
    } else {
      console.log(`releasable ${sha}: run ${verdict.runId}`);
    }
  } else {
    const path = ".ci-blame-jobs";
    const manifest = NodeFS.existsSync(path) ? NodeFS.readFileSync(path, "utf8") : undefined;
    const selection = ciSelectionManifest(
      process.env.GITHUB_REF ?? "",
      process.env.GITHUB_SHA,
      manifest,
      process.env.GITHUB_EVENT_NAME ?? "",
    );
    const outputs = [
      `selection_manifest=${JSON.stringify(selection)}`,
      `jobs=${JSON.stringify(selection.jobs)}`,
      `blame=${selection.blame}`,
    ];
    for (const [job, matrix] of Object.entries(selection.matrices))
      outputs.push(`${job}=${JSON.stringify(matrix)}`);
    NodeFS.appendFileSync(process.env.GITHUB_OUTPUT!, outputs.join("\n") + "\n");
  }
}
