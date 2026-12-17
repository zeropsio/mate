// @effect-diagnostics nodeBuiltinImport:off -- exercise the host gate's file discovery.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";
import {
  buildGateGraph,
  checksLogRow,
  prepareLockPolicyCache,
  ciStageSteps,
  selectGateSteps,
  testStages,
  webBuildInputs,
} from "./gate-changed.ts";
import { failureSummary } from "./gate-log.ts";
import { laptopRunWorkers } from "./lib/test-worker-budget.ts";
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
  NodeFS.writeFileSync(
    NodePath.join(root, "apps/app/tsconfig.json"),
    '{\n  // the app compiles a shared script too\n  "include": ["src", "../../scripts/lib/shared.ts"]\n}\n',
  );
  const graph = buildGateGraph(root);
  const select = (paths: string[]) =>
    selectGateSteps(graph, { comparison: "base", existing: paths, paths, tests: false });
  return { root, select };
}

// witness: scripts/gate-changed.ts | context.ci ? make(context) : []; → make(context);
it("GA66: A ship's gate runs the cheap checks scoped to its diff and leaves T1, the builds, kit render, release smoke, the lockfile policy and the resource monitor's checks to CI on main; breaks: a ship runs a CI stage on the laptop again, so every landing pays for what CI runs anyway", () => {
  const { root, select } = stageFixture();
  try {
    const names = select(["scripts/gate-changed.ts"]).steps.map((stage) => stage.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "sentences",
        "guard ledgers",
        "owner map",
        "PR assets",
        "package shells",
      ]),
    );
    for (const ciStage of [
      "t1",
      "build web client",
      "kit render",
      "pack server",
      "release smoke",
      "lockfile policy",
      "resource monitor formatting",
      "resource monitor tests",
    ])
      expect(names).not.toContain(ciStage);
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate-changed.ts | typecheckPackages(c.changed, c.packages) → []
it("GA-TYPES: A ship's gate typechecks the packages its diff touches and leaves the others; breaks: a type error in a changed package's file, a test file's too, lands, and main's Check Types turns red for every release behind it", () => {
  const { root, select } = stageFixture();
  try {
    const names = select(["apps/app/src/view.ts"]).steps.map((stage) => stage.name);
    expect(names).toContain("typecheck app");
    expect(names).not.toContain("typecheck scripts");
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate-changed.ts | typecheckPackages(c.changed, c.packages) → typecheckPackages(c.paths, c.packages)
it("GA-TYPES-COMMENTS: A ship's gate typechecks a package whose diff changes only comments; breaks: a removed @ts-expect-error lands unchecked, and main's Check Types turns red for every release behind it", () => {
  const { root } = stageFixture();
  try {
    const names = selectGateSteps(buildGateGraph(root), {
      comparison: "base",
      existing: ["apps/app/src/view.ts"],
      paths: [],
      changed: ["apps/app/src/view.ts"],
      tests: false,
    }).steps.map((stage) => stage.name);
    expect(names).toContain("typecheck app");
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate-changed.ts | paths.some((path) => path === entry || path.startsWith(`${entry}/`)), → false,
it("GA-TYPES-COMPILES: A ship's gate typechecks a package whose tsconfig compiles a changed file outside it; breaks: a changed signature in a shared script lands, its caller in another package no longer compiles, and main's Check Types turns red", () => {
  const { root, select } = stageFixture();
  try {
    const names = select(["scripts/lib/shared.ts"]).steps.map((stage) => stage.name);
    expect(names).toContain("typecheck app");
    expect(names).toContain("typecheck scripts");
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate-changed.ts | !/^(?:apps|packages)\/[^/]+\/src\//u.test(path) || → !path.startsWith("apps/web/src/") ||
it("GA-CYCLES-PACKAGES: A ship's gate runs the runtime cycle ratchet when a workspace package outside the ratchet's roots gains a runtime import, since the ratchet follows its aliases there; breaks: a re-export closes a cycle through that package, lands, and main's ratchet turns red", () => {
  const { root } = stageFixture();
  try {
    const path = "packages/lib/src/shared.ts";
    NodeFS.mkdirSync(NodePath.join(root, "packages/lib/src"), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(root, path), 'export { id } from "../protocol";\n');
    const graph = buildGateGraph(root, new Map([[path, "export const id = 1;\n"]]));
    const names = selectGateSteps(graph, {
      comparison: "base",
      existing: [path],
      paths: [path],
      tests: false,
    }).steps.map((stage) => stage.name);
    expect(names).toContain("runtime cycle ratchet");
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate-changed.ts | [...now].some((request) => !before.has(request)) → [...now].some((request) => before.has(request))
it("GA-CYCLES: A ship's gate runs the runtime cycle ratchet when its diff gives a source file a runtime import its base lacks, and leaves it to CI for a change that adds none; breaks: a ship lands the import that closes a cycle, and main's runtime cycle ratchet turns red for every release behind it", () => {
  const { root } = stageFixture();
  try {
    const path = "apps/web/src/b.ts";
    NodeFS.mkdirSync(NodePath.join(root, "apps/web/src"), { recursive: true });
    const names = (text: string) => {
      NodeFS.writeFileSync(NodePath.join(root, path), text);
      const graph = buildGateGraph(
        root,
        new Map([[path, 'import type { A } from "./a";\nexport const b = 1;\n']]),
      );
      return selectGateSteps(graph, {
        comparison: "base",
        existing: [path],
        paths: [path],
        tests: false,
      }).steps.map((stage) => stage.name);
    };
    expect(names('import type { A } from "./a";\nexport const b = 2;\n')).not.toContain(
      "runtime cycle ratchet",
    );
    expect(names('import { a } from "./a";\nexport const b = a;\n')).toContain(
      "runtime cycle ratchet",
    );
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate-changed.ts | c.ci || c.existing.some((path) => path.startsWith(".github/workflows/")) → c.ci
it("GA-WORKFLOWS: A ship's gate lints the workflows' schema only when its diff touches a workflow; breaks: a workflow edit lands unlinted, or every landing waits on a Go toolchain a Mate's container does not have", () => {
  const { root, select } = stageFixture();
  try {
    const names = (paths: string[]) => select(paths).steps.map((stage) => stage.name);
    expect(names([".github/workflows/ci.yml"])).toContain("workflow schema");
    expect(names(["scripts/gate-changed.ts"])).not.toContain("workflow schema");
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate-changed.ts | return { steps, ownedUnits: [], stopsTheRest: new Set<string>() }; → return { steps, ownedUnits: [], stopsTheRest: stopsTheRestWhenRed };
it("GA-ITEM-REDS: An item check lets every stage run to its end when one is red, so one run names every kind of red, while a ship's gate still stops at a red sentences or touched-files stage; breaks: an agent reruns the item check once per kind of red, each run costing a minute", () => {
  const { root, select } = stageFixture();
  try {
    const paths = ["scripts/gate-changed.ts"];
    const item = selectGateSteps(buildGateGraph(root), {
      comparison: "base",
      existing: paths,
      paths,
      tests: false,
      item: { units: [] },
    });
    expect(item.steps.map((stage) => stage.name)).toContain("sentences");
    expect([...item.stopsTheRest]).toEqual([]);
    expect([...select(paths).stopsTheRest].sort()).toEqual(["check touched files", "sentences"]);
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
it("GA6: CI builds the web client with the prod setup's switches, the design harness beside it, as prod does", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "gate-harness-"));
  try {
    for (const directory of ["apps/web", "packages", "infra"])
      NodeFS.mkdirSync(NodePath.join(root, directory), { recursive: true });
    NodeFS.writeFileSync(
      NodePath.join(root, "apps/web/package.json"),
      JSON.stringify({ name: "@t3tools/web", scripts: { build: "vp build" } }),
    );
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
    const web = ciStageSteps(root, "web-build", []).find(
      (stage) => stage.name === "build web client",
    );
    expect(web?.env).toEqual({ VITE_APP_SHELL_WORKER: "app-shell", VITE_DESIGN_HARNESS: "beside" });
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate-changed.ts | ...(deployed && present.has(deployFile) ? [deployFile] : []), → ...[],
it("GA-WEBINPUTS: The web release's inputs are the web package's files, its workspace dependencies and the prod setup, never a doc; breaks: every docs push to main cuts a web-v* tag and starts a prod build", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "gate-web-inputs-"));
  try {
    for (const directory of [
      "apps/web/src",
      "packages/kit/src",
      "apps/server/src",
      "docs",
      "infra",
    ])
      NodeFS.mkdirSync(NodePath.join(root, directory), { recursive: true });
    const files: Record<string, string> = {
      "apps/web/package.json": JSON.stringify({
        name: "@t3tools/web",
        dependencies: { "@t3tools/kit": "workspace:*" },
      }),
      "packages/kit/package.json": JSON.stringify({ name: "@t3tools/kit" }),
      "apps/server/package.json": JSON.stringify({ name: "t3" }),
      "apps/web/src/main.ts": "export {};\n",
      "apps/web/README.md": "# web\n",
      "packages/kit/src/button.ts": "export {};\n",
      "apps/server/src/main.ts": "export {};\n",
      "docs/web.md": "# web\n",
      "zerops.yml": "zerops: []\n",
    };
    for (const [path, text] of Object.entries(files))
      NodeFS.writeFileSync(NodePath.join(root, path), text);
    const paths = Object.keys(files);
    const inputs = webBuildInputs(root, paths, buildGateGraph(root, new Map(), paths));
    expect(inputs).toContain("apps/web/src/main.ts");
    expect(inputs).toContain("packages/kit/src/button.ts");
    expect(inputs).toContain("zerops.yml");
    expect(inputs).not.toContain("apps/web/README.md");
    expect(inputs).not.toContain("docs/web.md");
    expect(inputs).not.toContain("apps/server/src/main.ts");
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate-changed.ts | String(laptopRunWorkers), → "0",
it("GA-RUNWORKERS: A test run the gate starts on the laptop takes a fixed share of the cores; breaks: each run sizes its pool to the whole laptop that every builder's ships share", () => {
  const [stage] = testStages(["scripts/a.test.ts"], []);
  const at = stage!.args.indexOf("--maxWorkers");
  expect(at).toBeGreaterThan(-1);
  expect(stage!.args[at + 1]).toBe(String(laptopRunWorkers));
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
