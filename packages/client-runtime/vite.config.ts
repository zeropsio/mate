import "vite-plus/test/config";
import { defineConfig } from "vite-plus";
import baseConfig from "../../vite.config.ts";
import { checkReporters } from "../../scripts/lib/check-reporter.ts";

export default defineConfig({
  test: {
    reporters: checkReporters(process.env),
    environment: "node",
    // The root config owns the per-test and per-hook budget. T1 runs this package with this file,
    // so without these lines Vitest's default 5 s failed millisecond cases whenever a loaded
    // machine stalled the worker.
    testTimeout: baseConfig.test?.testTimeout,
    hookTimeout: baseConfig.test?.hookTimeout,
    include: ["src/**/*.test.ts"],
    // Share the contract and Effect graphs; tests clean up their own state between files.
    isolate: false,
    globalSetup: ["../shared/src/testing/longTempDir.ts"],
    // Tables declare tests through `it.each(rows)("$title", …)`: the title is the row's whole sentence.
    taskTitleValueFormatTruncate: Number.MAX_SAFE_INTEGER,
  },
});
