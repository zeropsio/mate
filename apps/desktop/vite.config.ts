import "vite-plus/test/config";
import { defineConfig } from "vite-plus";

import { checkReporters } from "../../scripts/lib/check-reporter.ts";

export default defineConfig({
  pack: ["src/main.ts", "src/preload.ts"].map((entry, index) => ({
    entry: [entry],
    format: "cjs" as const,
    outDir: "dist",
    outExtensions: () => ({ js: ".cjs" }),
    dts: false,
    clean: index === 0,
    deps: { neverBundle: ["electron"] },
  })),
  test: { reporters: checkReporters(process.env) },
});
