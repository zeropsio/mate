// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- Vite's build runs outside Effect.
/**
 * The design harness's pass of a `beside` build (`vite.config.ts`), two ways in. Where the builder
 * has room it is the app build's worker and compiles beside it: its config arrives as
 * `workerData`. Where it has none (`buildHasRoom`) the app's build leaves the pass alone and this
 * runs as a process after it (`build:harness`), adding the harness's files to what the app wrote;
 * any other build has no pass to run and this does nothing.
 */
import * as NodePath from "node:path";
import * as NodeWorkerThreads from "node:worker_threads";
import { build, type InlineConfig } from "vite-plus";

import { buildHasRoom, DESIGN_HARNESS_PASS } from "./designHarnessPass.ts";

async function pass(config: InlineConfig) {
  const startedAt = performance.now();
  console.log(`[design harness] Started at ${new Date().toISOString()}`);
  await build(config);
  console.log(`[design harness] Built in ${((performance.now() - startedAt) / 1000).toFixed(2)}s`);
}

if (!NodeWorkerThreads.isMainThread) {
  await pass(NodeWorkerThreads.workerData as InlineConfig);
} else if (process.env.VITE_DESIGN_HARNESS?.trim() === "beside" && !buildHasRoom) {
  const web = NodePath.join(import.meta.dirname, "..");
  process.env[DESIGN_HARNESS_PASS] = "1";
  await pass({
    configFile: NodePath.join(web, "vite.config.ts"),
    root: web,
    logLevel: "warn",
    publicDir: false,
    // Into the app's own folder, leaving the app's files and its service worker as they are.
    build: { emptyOutDir: false, manifest: false },
  });
}
