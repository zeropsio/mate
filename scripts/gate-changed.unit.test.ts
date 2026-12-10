// @effect-diagnostics nodeBuiltinImport:off -- exercise the host gate's file discovery.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";
import {
  buildGateGraph,
  prepareLockPolicyCache,
  selectGateSteps,
  stageCommand,
  stageInputSets,
} from "./gate-changed.ts";
import {
  canReuseStage,
  checkoutIndex,
  stageInputHash,
  stageKey,
  testStageInputs,
  toolchainIdentity,
} from "./gate/stage-reuse.ts";
import { failureSummary } from "./gate-log.ts";

// witness: scripts/gate-changed.ts | gateChanged || paths.some((path) => files.has(path)) → paths.some((path) => files.has(path))
it("GA3: a diff that changes a stage's definition selects that stage", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "gate-stages-"));
  try {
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
      NodePath.join(root, "scripts/check-runtime-cycles.ts"),
      'import "./gate-input-scopes.ts";',
    );
    NodeFS.writeFileSync(NodePath.join(root, "scripts/gate-input-scopes.ts"), "export {};");
    const graph = buildGateGraph(root);
    const select = (paths: string[], build = true) => {
      const inputs = stageInputSets(root, paths, graph);
      return selectGateSteps(graph, {
        comparison: "base",
        existing: paths,
        paths,
        tests: false,
        inputs,
        build,
      });
    };

    const gate = select(["scripts/gate-changed.ts"]);
    const names = gate.steps.map((stage) => stage.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "PR assets",
        "package shells",
        "workflow schema",
        "release smoke",
        "lockfile policy",
        "owner map",
        "runtime cycle ratchet",
        "resource monitor formatting",
        "build web client",
        "kit render",
        "pack server",
        "typecheck scripts",
        "typecheck app",
      ]),
    );
    expect(names).not.toContain("resource monitor tests");
    const noBuild = select(["scripts/gate-changed.ts"], false);
    expect(noBuild.buildsSkipped).toEqual(["build web client", "kit render", "pack server"]);
    const noBuildNames = noBuild.steps.map((stage) => stage.name);
    expect(noBuildNames).toContain("owner map");
    expect(noBuildNames).not.toContain("kit render");
    expect(noBuildNames).not.toContain("pack server");

    const release = select(["scripts/release-smoke.ts"]).steps.map((stage) => stage.name);
    expect(release).toContain("release smoke");
    expect(release).not.toContain("PR assets");
    const runtime = select(["scripts/gate-input-scopes.ts"]).steps.map((stage) => stage.name);
    expect(runtime).toContain("runtime cycle ratchet");
    expect(runtime).not.toContain("PR assets");
    const ordinary = select(["scripts/unrelated.ts"]).steps.map((stage) => stage.name);
    expect(ordinary).not.toContain("PR assets");
    expect(ordinary).not.toContain("typecheck app");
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
    for (const directory of ["apps/web", "packages", "infra", "docs"])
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

// witness: scripts/gate/stage-reuse.ts | hash.update(bytes); → hash.update(Buffer.alloc(0));
it("GA4: a passing guard stage is reused only while its identified inputs match", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "gate-guard-"));
  try {
    NodeFS.writeFileSync(NodePath.join(root, "guarded.ts"), "one");
    NodeFS.writeFileSync(NodePath.join(root, "guard.ts"), "guard code");
    const fingerprint = () => stageInputHash(root, ["guarded.ts", "guard.ts"], "baseline");
    const previous = {
      selectionHash: "old selection",
      stageHashes: { "guard ledgers": fingerprint() },
      selectedStages: [{ name: "guard ledgers" }],
      results: [{ name: "guard ledgers", status: 0, durationMs: 1 }],
    };
    const reuse = (identified = true) =>
      canReuseStage("guard ledgers", fingerprint(), "new selection", previous, identified);
    expect(reuse()).toBe(true);
    expect(reuse(false)).toBe(false);
    NodeFS.writeFileSync(NodePath.join(root, "guarded.ts"), "two");
    expect(reuse()).toBe(false);
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

const passedStage = (name: string, fingerprint: string) => ({
  completed: true,
  selectionHash: "selection",
  stageHashes: { [name]: fingerprint },
  selectedStages: [{ name }],
  results: [{ name, status: 0, durationMs: 1 }],
});

// witness: scripts/gate/stage-reuse.ts | previous.completed !== true → previous.completed === true
it("GA19: T1 reuses a completed worktree receipt with matching inputs", () => {
  const index = "H 100644 78981922613b2afb6025042ff6bd878ac1994e85 0\tsource.ts\0";
  const { tracked, cleanBlobs } = checkoutIndex(index, "");
  const fingerprint = () => testStageInputs(".", [...tracked], cleanBlobs, "installed tools");
  const passed = passedStage("t1", fingerprint());
  expect(canReuseStage("t1", fingerprint(), "selection", passed, false)).toBe(true);
  expect(
    canReuseStage("t1", fingerprint(), "selection", { ...passed, completed: false }, false),
  ).toBe(false);
});

// witness: scripts/gate/stage-reuse.ts | stage === "0" && !dirty.has(path) → stage === "0"
it("GA20: editing one indexed source runs T1 and unit witness replay again", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "gate-tests-"));
  try {
    const index = "H 100644 78981922613b2afb6025042ff6bd878ac1994e85 0\tsource.ts\0";
    const fingerprint = (changed: string) => {
      const { tracked, cleanBlobs } = checkoutIndex(index, changed);
      return testStageInputs(root, [...tracked], cleanBlobs, "installed tools");
    };
    const before = fingerprint("");
    NodeFS.writeFileSync(NodePath.join(root, "source.ts"), "export const tick = 2;\n");
    const after = fingerprint("source.ts\0");
    for (const name of ["t1", "unit witness replay"]) {
      expect(canReuseStage(name, after, "selection", passedStage(name, before), false)).toBe(false);
    }
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: scripts/gate/stage-reuse.ts | const bytes = NodeFS.readFileSync(absolute); → const bytes = path === "node_modules/.bin/vp" ? Buffer.alloc(0) : NodeFS.readFileSync(absolute);
it("GA21: a changed lockfile or vp executable invalidates a shared guard result", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "gate-tools-"));
  try {
    for (const path of [
      "vite.config.ts",
      "pnpm-lock.yaml",
      "node_modules/.modules.yaml",
      "node_modules/.bin/vp",
      "scripts/node_modules/vite-plus/package.json",
      "scripts/node_modules/madge/package.json",
      "scripts/node_modules/effect/package.json",
      "scripts/node_modules/@effect/platform-node/package.json",
    ]) {
      const file = NodePath.join(root, path);
      NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
      NodeFS.writeFileSync(file, "original");
    }
    const sharedKey = () => {
      const tools = toolchainIdentity(root);
      expect(tools).toBeDefined();
      return stageKey("guard inputs", tools!);
    };
    const original = sharedKey();
    const passed = passedStage("guard ledgers", original);
    for (const path of ["pnpm-lock.yaml", "node_modules/.bin/vp"]) {
      const file = NodePath.join(root, path);
      NodeFS.writeFileSync(file, "changed");
      expect(canReuseStage("guard ledgers", sharedKey(), "selection", passed, true)).toBe(false);
      NodeFS.writeFileSync(file, "original");
    }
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

// witness: scripts/gate-changed.ts |     ...(stage.env === undefined ? {} : { env }), →     env: stage.env,
it("GA57: A stage's fingerprint names its command without the paths one run makes for itself, so a lockfile policy that passed is reused while the lockfile and manifests match; breaks: every gate and landing runs the lockfile policy again", () => {
  const policy = (cache: string, args: string[]) => ({
    name: "lockfile policy",
    command: "vp",
    args,
    env: { PNPM_CONFIG_TRUST_LOCKFILE: "false", PNPM_CONFIG_CACHE_DIR: cache },
  });
  const args = ["install", "--frozen-lockfile", "--lockfile-only", "--ignore-scripts"];
  expect(stageCommand(policy("/tmp/mate-lock-policy-101", args), "base")).toEqual(
    stageCommand(policy("/tmp/mate-lock-policy-202", args), "base"),
  );
  expect(stageCommand(policy("/tmp/mate-lock-policy-101", args), "base")).not.toEqual(
    stageCommand(policy("/tmp/mate-lock-policy-101", ["install"]), "base"),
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
