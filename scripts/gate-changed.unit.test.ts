// @effect-diagnostics nodeBuiltinImport:off -- exercise the host gate's file discovery.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";
import {
  buildGateGraph,
  checksLogRow,
  prepareLockPolicyCache,
  selectGateSteps,
  stageInputSets,
} from "./gate-changed.ts";
import { failureSummary } from "./gate-log.ts";
import { reportStageCpu, stageCpuSeconds, stageCpuVariable } from "./lib/worker-cpu.ts";

/** A workspace of two typechecked packages and the gate's selection for a diff of `paths`. */
function stageFixture() {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "gate-stages-"));
  for (const directory of ["scripts", "apps/app", "packages", "infra", ".github/workflows"])
    NodeFS.mkdirSync(NodePath.join(root, directory), { recursive: true });
  NodeFS.writeFileSync(
    NodePath.join(root, "scripts/package.json"),
    JSON.stringify({ name: "scripts", scripts: { typecheck: "tsc" } }),
  );
  NodeFS.writeFileSync(
    NodePath.join(root, "apps/app/package.json"),
    JSON.stringify({ name: "app", scripts: { typecheck: "tsc" } }),
  );
  const graph = buildGateGraph(root);
  const select = (paths: string[], build = true) =>
    selectGateSteps(graph, {
      comparison: "base",
      existing: paths,
      paths,
      tests: false,
      inputs: stageInputSets(root, paths, graph),
      build,
    });
  return { root, select };
}

// witness: scripts/gate-changed.ts | gateChanged || paths.some((path) => files.has(path)) → paths.some((path) => files.has(path))
it("GA3: a diff that changes a stage's definition selects that stage", () => {
  const { root, select } = stageFixture();
  try {
    const names = select(["scripts/gate-changed.ts"]).steps.map((stage) => stage.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "release smoke",
        "lockfile policy",
        "resource monitor formatting",
        "build web client",
        "pack server",
      ]),
    );
    expect(names).not.toContain("resource monitor tests");
    const noBuild = select(["scripts/gate-changed.ts"], false);
    expect(noBuild.buildsSkipped).toEqual(["build web client", "pack server"]);
    expect(noBuild.steps.map((stage) => stage.name)).not.toContain("pack server");
    const release = select(["scripts/release-smoke.ts"]).steps.map((stage) => stage.name);
    expect(release).toContain("release smoke");
    expect(release).not.toContain("build web client");
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate-changed.ts | packages: item ? typecheckPackages(paths, workspace) : workspace, → packages: typecheckPackages(paths, workspace),
it("GA66: Every gate stage runs for any diff and typechecks every package, except the builds, release smoke, the lockfile policy and the resource monitor's checks, which run when the diff touches what they read, and the runtime cycle ratchet and kit render, which run in CI only; breaks: a landing skips a check by a hand-kept input list, or runs a check that has only ever caught in CI", () => {
  const { root, select } = stageFixture();
  try {
    const names = select(["scripts/unrelated.ts"]).steps.map((stage) => stage.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "PR assets",
        "package shells",
        "workflow schema",
        "owner map",
        "state shapes",
        "typecheck scripts",
        "typecheck app",
      ]),
    );
    for (const scoped of [
      "release smoke",
      "lockfile policy",
      "resource monitor formatting",
      "build web client",
      "pack server",
      "runtime cycle ratchet",
      "kit render",
    ])
      expect(names).not.toContain(scoped);
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate-changed.ts | [...paths, ...(related?.select(paths) ?? [])] → [...paths]
it("GA38: A whole's part checks its items with the sentences, touched files, owner map, typecheck and T1's cases of the units its change reaches; breaks: a part runs the landing's stages or misses a unit importing its change", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "gate-item-"));
  try {
    for (const directory of ["scripts", "apps/app/src", "packages", "infra"])
      NodeFS.mkdirSync(NodePath.join(root, directory), { recursive: true });
    const write = (path: string, text: string) =>
      NodeFS.writeFileSync(NodePath.join(root, path), text);
    write("apps/app/package.json", JSON.stringify({ name: "app", scripts: { typecheck: "tsc" } }));
    write("scripts/check-runtime-cycles.ts", "export {};");
    write("apps/app/src/a.ts", "export const a = 1;");
    write("apps/app/src/b.ts", "export const b = 1;");
    write("apps/app/src/a.unit.test.ts", 'import { a } from "./a.ts";');
    write("apps/app/src/b.unit.test.ts", 'import { b } from "./b.ts";');
    write("apps/app/src/a.test.ts", 'import { a } from "./a.ts";');
    const graph = buildGateGraph(root);
    const paths = ["apps/app/src/a.ts"];
    const selection = selectGateSteps(graph, {
      comparison: "base",
      existing: paths,
      paths,
      tests: false,
      inputs: stageInputSets(root, paths, graph),
      build: true,
      item: { units: ["apps/app/src/a.unit.test.ts", "apps/app/src/b.unit.test.ts"] },
    });
    expect(selection.steps.map((stage) => stage.name)).toEqual([
      "sentences",
      "check touched files",
      "owner map",
      "typecheck app",
      "t1 units",
    ]);
    expect(selection.steps.at(-1)?.args).toEqual([
      "scripts/t1.ts",
      "units",
      "apps/app/src/a.unit.test.ts",
    ]);
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate-changed.ts | const deployedBuildSwitches = ["VITE_APP_SHELL_WORKER", "VITE_DESIGN_HARNESS"] as const; → const deployedBuildSwitches = ["VITE_APP_SHELL_WORKER"] as const;
it("GA6: a diff touching a design harness page builds the web client with the harness beside it, as prod does", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "gate-harness-"));
  try {
    for (const directory of ["apps/web", "packages", "infra", "docs", ".github/workflows"])
      NodeFS.mkdirSync(NodePath.join(root, directory), { recursive: true });
    NodeFS.writeFileSync(
      NodePath.join(root, "apps/web/package.json"),
      JSON.stringify({ name: "@t3tools/web", scripts: { build: "vp build" } }),
    );
    NodeFS.writeFileSync(NodePath.join(root, "apps/web/design-board.html"), "<html></html>");
    NodeFS.writeFileSync(NodePath.join(root, "docs/notes.md"), "# Notes\n");
    NodeFS.writeFileSync(
      NodePath.join(root, "zerops.yml"),
      [
        "zerops:",
        "  - setup: prod",
        "    build:",
        "      envVariables:",
        "        VITE_APP_SHELL_WORKER: app-shell",
        "        VITE_DESIGN_HARNESS: beside",
        "        VITE_HQ_URL: https://hq.example",
        "",
      ].join("\n"),
    );
    const graph = buildGateGraph(root);
    const existing = [
      "apps/web/package.json",
      "apps/web/design-board.html",
      "docs/notes.md",
      "zerops.yml",
    ];
    const select = (paths: string[]) =>
      selectGateSteps(graph, {
        comparison: "base",
        existing,
        paths,
        tests: false,
        inputs: stageInputSets(root, [...existing, ...paths], graph),
        build: true,
      }).steps;

    const web = select(["apps/web/design-board.html"]).find(
      (stage) => stage.name === "build web client",
    );
    expect(web?.env).toEqual({ VITE_APP_SHELL_WORKER: "app-shell", VITE_DESIGN_HARNESS: "beside" });
    expect(select(["docs/notes.md"]).map((stage) => stage.name)).not.toContain("build web client");
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate-log.ts | (?!ledger reconciled\b) → (?=ledger reconciled\b)
it("GA5: a failed stage reports its first actionable error", () => {
  const output = [
    "guard cache: 5 hits, 0 misses",
    "no-raw-controls: ledger reconciled (2 entries)",
    "no-hand-popup: unlisted apps/web/src/popup.tsx:popup — add to the ledger",
    "TypeError: a later failure",
  ].join("\n");
  expect(failureSummary(output, "/tmp/stage.log").split("\n")[0]).toBe(
    "First error: no-hand-popup: unlisted apps/web/src/popup.tsx:popup — add to the ledger",
  );
  expect(failureSummary("ledger could not be loaded\n", "/tmp/stage.log").split("\n")[0]).toBe(
    "First error: ledger could not be loaded",
  );
  expect(
    failureSummary("T1 1384 cases 60.1 s (budget 60 s)\nT1 over budget\n", "/tmp/stage.log").split(
      "\n",
    )[0],
  ).toBe("First error: T1 over budget");
  expect(
    failureSummary(
      "no-frame-per-tick: ledger reconciled (0 entries)\napps/web/src/theme.css: unsupported motion\nno-infinite-motion: unlisted theme.css:motion\n",
      "/tmp/stage.log",
    ).split("\n")[0],
  ).toBe("First error: apps/web/src/theme.css: unsupported motion");
});

// witness: scripts/gate-log.ts | .slice(0, failureItemCap) → .slice(0)
it("GA53: A red check shows at most ten failures and names the log that holds the rest; breaks: a red typecheck or test run pours every error into the reader's context", () => {
  const errors = Array.from(
    { length: 12 },
    (_, index) => `src/a.ts(${index + 1},7): error TS2322: Type 'number' is not assignable.`,
  );
  expect(failureSummary(errors.join("\n"), "/tmp/stage.log")).toBe(
    [...errors.slice(0, 10), "+2 more in /tmp/stage.log"].join("\n"),
  );
});

// witness: scripts/gate-changed.ts | NodeFS.symlinkSync(NodePath.join(shared, "v11"), NodePath.join(cache, "v11"), "dir"); → NodeFS.mkdirSync(NodePath.join(cache, "v11"));
it("GA65: The lockfile policy's run starts with no recorded pass and keeps the registry metadata the runs before it fetched; breaks: a recorded pass skips a later run's check, or every gate downloads the registry's metadata again", () => {
  const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "gate-lock-policy-"));
  try {
    const cache = NodePath.join(home, "run");
    const shared = NodePath.join(home, "shared");
    prepareLockPolicyCache(cache, shared);
    NodeFS.writeFileSync(NodePath.join(cache, "lockfile-verified.jsonl"), "{}\n");
    NodeFS.mkdirSync(NodePath.join(cache, "v11/metadata"), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(cache, "v11/metadata/react.json"), "{}");
    prepareLockPolicyCache(cache, shared);
    expect(NodeFS.existsSync(NodePath.join(cache, "lockfile-verified.jsonl"))).toBe(false);
    expect(NodeFS.existsSync(NodePath.join(cache, "v11/metadata/react.json"))).toBe(true);
  } finally {
    NodeFS.rmSync(home, { recursive: true, force: true });
  }
});

// witness: scripts/gate-changed.ts | const cpu = result.cpuSeconds === undefined ? "" : result.cpuSeconds.toFixed(2); → const cpu = "";
it("GA-CPU-LOGGED: A stage's row in the checks log carries the CPU seconds the stage measured and leaves the column empty when it measured none; breaks: a landing's CPU cost leaves no trace in the log, or an unmeasured stage reads as zero CPU", () => {
  const time = "2026-12-11 07:00 CET";
  expect(
    checksLogRow(time, "z3 b33", { name: "t1", status: 0, durationMs: 90_000, cpuSeconds: 47.256 }),
  ).toBe(`${time}\tz3 b33\tgate t1\tpassed\t1.500\t47.26\n`);
  expect(checksLogRow(time, "gate", { name: "lint", status: 1, durationMs: 6_000 })).toBe(
    `${time}\tgate\tgate lint\tcaught\t0.100\t\n`,
  );
});

// witness: scripts/lib/worker-cpu.ts | NodeFS.writeFileSync(path, `${seconds.toFixed(2)}\n`); → NodeFS.writeFileSync(path, "");
it("GA-CPU-HANDOFF: The CPU seconds a stage reports under the gate's variable read back for its row, and a stage that wrote none or no number reads as unmeasured; breaks: every row's CPU column stays empty while the gate is green, or a missing file logs zero CPU", () => {
  const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "stage-cpu-"));
  const previous = process.env[stageCpuVariable];
  try {
    const path = NodePath.join(directory, "1.cpu");
    process.env[stageCpuVariable] = path;
    reportStageCpu(47.256);
    expect(stageCpuSeconds(path)).toBe(47.26);
    expect(stageCpuSeconds(NodePath.join(directory, "2.cpu"))).toBeUndefined();
    NodeFS.writeFileSync(path, "\n");
    expect(stageCpuSeconds(path)).toBeUndefined();
  } finally {
    if (previous === undefined) delete process.env[stageCpuVariable];
    else process.env[stageCpuVariable] = previous;
    NodeFS.rmSync(directory, { recursive: true, force: true });
  }
});
