// @effect-diagnostics nodeBuiltinImport:off -- the build cache it tests is directories moved by rename.
import { expect, it } from "vite-plus/test";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { keepCache, restoreCache, sourceOf, stagingBuild, takeCheckout } from "./deploy-web.ts";

const base = {
  setup: "static-web",
  build: {
    prepareCommands: ["get pnpm"],
    buildCommands: ["install", "build"],
    deployFiles: ["apps/web/~dist"],
    cache: ["build/pnpm-store", "node_modules", "apps/*/node_modules"],
    envVariables: { CI: "1", WORKERS: "0" },
  },
  run: { base: "alpine/static@1.0", routing: { root: "dist" } },
};
const staging = (
  build: Record<string, unknown>,
  run: unknown = { routing: { headers: ["h"] } },
) => ({
  zerops: [base, { setup: "staging", extends: "static-web", build, run }],
});
const vars = { MATE_HQ_URL: "https://hq.alfa", zeropsSubdomain: "https://web.alfa" };
const run = { base: "alpine/static@1.0", routing: { root: "dist", headers: ["h"] } };

// witness: scripts/deploy-web.ts | if (value === null) delete out[key]; → if (value === null) out[key] = value;
it("GA58: A test target's web deploy builds what zerops.yml's staging setup of that commit declares, through extends, with the service's own variables; breaks: alfa's web is built with other commands or another HQ than a Zerops build of the same setup", () => {
  expect(
    stagingBuild(
      staging({
        buildCommands: ["check", "install", "build"],
        envVariables: { HQ: "${RUNTIME_MATE_HQ_URL}", WEB: "${RUNTIME_zeropsSubdomain}" },
      }),
      vars,
    ),
  ).toEqual({
    commands: ["get pnpm", "check", "install", "build"],
    env: { CI: "1", WORKERS: "0", HQ: "https://hq.alfa", WEB: "https://web.alfa" },
    deployFiles: ["apps/web/~dist"],
    cache: ["build/pnpm-store", "node_modules", "apps/*/node_modules"],
    run,
  });
  expect(
    stagingBuild(staging({ buildCommands: "build only", envVariables: { WORKERS: null } }), vars),
  ).toEqual({
    commands: ["get pnpm", "build only"],
    env: { CI: "1" },
    deployFiles: ["apps/web/~dist"],
    cache: ["build/pnpm-store", "node_modules", "apps/*/node_modules"],
    run,
  });
});

// witness: scripts/deploy-web.ts | throw new Error(`forbidden build variable ${key}`); → continue;
it("GA59: A test target's web deploy refuses a build variable its service lacks and a backend pin; breaks: a deploy ships a web pointed at no HQ or at one backend", () => {
  expect(() => stagingBuild(staging({ envVariables: { HQ: "${RUNTIME_MISSING}" } }), vars)).toThrow(
    "unresolved build variable HQ",
  );
  expect(() => stagingBuild(staging({ envVariables: { VITE_WS_URL: "wss://x" } }), vars)).toThrow(
    "forbidden build variable VITE_WS_URL",
  );
});

// witness: scripts/deploy-web.ts | entry.replace("~", "") → entry
it("GA60: A test target's web deploy sends the files from where the build leaves them; breaks: zcli deploys an empty or wrong directory", () => {
  expect(sourceOf("apps/web/~dist")).toBe("apps/web/dist");
});

// witness: scripts/deploy-web.ts | NodeFS.renameSync(NodePath.join(taken, entry), NodePath.join(root, entry)); → NodeFS.rmSync(NodePath.join(taken, entry), { recursive: true });
it("GA-CACHE: A test target's web build starts from the setup's cache paths the last build left, as a Zerops build does, the pnpm store's symlink left in place; breaks: each web deploy installs node_modules and compiles every React file again (33-46 s)", () => {
  const cache = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "deploy-web-test-"));
  const kept = NodePath.join(cache, "kept");
  const patterns = ["build/pnpm-store", "node_modules", "apps/*/node_modules"];
  const write = (root: string, file: string) => {
    NodeFS.mkdirSync(NodePath.dirname(NodePath.join(root, file)), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(root, file), file);
  };
  try {
    const first = NodePath.join(cache, "first");
    write(first, "node_modules/.cache/react-compiler/entry");
    write(first, "apps/web/node_modules/dep/index.js");
    write(first, "apps/web/src/main.ts");
    NodeFS.mkdirSync(NodePath.join(cache, "store"));
    NodeFS.mkdirSync(NodePath.join(first, "build"));
    NodeFS.symlinkSync(NodePath.join(cache, "store"), NodePath.join(first, "build/pnpm-store"));
    keepCache(first, kept, patterns);
    expect(NodeFS.existsSync(NodePath.join(first, "node_modules"))).toBe(false);
    expect(NodeFS.existsSync(NodePath.join(first, "apps/web/src/main.ts"))).toBe(true);
    expect(NodeFS.lstatSync(NodePath.join(first, "build/pnpm-store")).isSymbolicLink()).toBe(true);

    const second = NodePath.join(cache, "second");
    write(second, "apps/web/src/main.ts");
    restoreCache(second, kept, patterns);
    expect(
      NodeFS.existsSync(NodePath.join(second, "node_modules/.cache/react-compiler/entry")),
    ).toBe(true);
    expect(
      NodeFS.readFileSync(
        NodePath.join(second, "node_modules/.cache/react-compiler/entry"),
        "utf8",
      ),
    ).toBe("node_modules/.cache/react-compiler/entry");
    expect(NodeFS.existsSync(NodePath.join(second, "apps/web/node_modules/dep/index.js"))).toBe(
      true,
    );
    expect(NodeFS.existsSync(NodePath.join(second, "build"))).toBe(false);
    expect(NodeFS.existsSync(kept)).toBe(false);

    const third = NodePath.join(cache, "third");
    restoreCache(third, kept, patterns);
    expect(NodeFS.existsSync(third)).toBe(false);
  } finally {
    NodeFS.rmSync(cache, { recursive: true, force: true });
  }
});

// witness: scripts/deploy-web.ts | if (owned) { → if (true) {
it("GA-CHECKOUT: A test target's web build takes the cache's one checkout path unless a deploy beside it holds it, and the next deploy takes it once the holder is done; breaks: two deploys build in one checkout, or a finished deploy leaves every later build uncached", async () => {
  const cache = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "deploy-web-test-"));
  try {
    const first = await takeCheckout(cache);
    expect([first.tree, first.owned]).toEqual([NodePath.join(cache, "checkout"), true]);
    const beside = await takeCheckout(cache);
    expect(beside.owned).toBe(false);
    expect(beside.tree).not.toBe(first.tree);
    await first.release();
    const next = await takeCheckout(cache);
    expect([next.tree, next.owned]).toEqual([NodePath.join(cache, "checkout"), true]);
    await next.release();
  } finally {
    NodeFS.rmSync(cache, { recursive: true, force: true });
  }
});
