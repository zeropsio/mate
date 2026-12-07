// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- Vite's build worker runs outside Effect.
import * as NodeWorkerThreads from "node:worker_threads";
import { build, type InlineConfig } from "vite-plus";

const startedAt = performance.now();
console.log(`[design harness] Started at ${new Date().toISOString()}`);
await build(NodeWorkerThreads.workerData as InlineConfig);
console.log(`[design harness] Built in ${((performance.now() - startedAt) / 1000).toFixed(2)}s`);
