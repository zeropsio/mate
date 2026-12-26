import "vite-plus/test/config";

import * as NodeURL from "node:url";

import { defineConfig, mergeConfig } from "vite-plus";

import baseConfig from "../../vite.config.ts";
import { SpreadShardSequencer } from "../../scripts/lib/spread-shard.ts";
import { recordPackInputs } from "../../scripts/lib/server-artifact-inputs.ts";
import { stateShapeHashes } from "../../scripts/lib/state-shapes.ts";

// The bundle used to inline only workspace packages, leaving every third-party
// runtime dep external. External deps must exist on the real filesystem (the WSL
// backend runs plain `wsl.exe -- node`, which cannot read inside an asar), so the
// desktop build unpacked `**\/node_modules\/**` wholesale: 13,875 loose files to
// support 20 native binaries. NSIS install time tracks file count, not bytes.
//
// Inverted here — bundle everything except the packages that genuinely cannot be
// inlined. See scripts/lib/cli-external-packages.ts for what earns an exemption.
import {
  isExternalCliDependency,
  shouldBundleCliDependency,
} from "../../scripts/lib/cli-external-packages.ts";

export { shouldBundleCliDependency };

const repositoryRoot = NodeURL.fileURLToPath(new URL("../..", import.meta.url));

export default mergeConfig(
  baseConfig,
  defineConfig({
    run: {
      tasks: {
        build: {
          command: "node scripts/cli.ts build",
          dependsOn: ["@t3tools/web#build"],
          cache: false,
        },
      },
    },
    pack: [
      {
        entry: ["src/bin.ts", "src/attachmentFitWorker.ts"],
        outDir: "dist",
        sourcemap: true,
        plugins: [recordPackInputs(repositoryRoot, "server")],
        // jsonc-parser's main is a UMD wrapper that requires its own files at run
        // time, which a bundle cannot carry; its ES build has extensionless
        // imports Node's loader rejects, so source imports the package and only
        // the bundle swaps in the ES build.
        alias: {
          "jsonc-parser": "jsonc-parser/lib/esm/main.js",
        },
        clean: true,
        deps: {
          // Both halves are required. `alwaysBundle` forces the JS dependencies in
          // (declared deps are external by default, which is what this change is
          // undoing). `neverBundle` forces the native packages out: returning
          // false from `alwaysBundle` only means "no opinion", so a transitive
          // dependency would still be bundled — which silently inlined
          // msgpackr-extract and its loader, losing native acceleration.
          alwaysBundle: shouldBundleCliDependency,
          neverBundle: (id: string) => isExternalCliDependency(id),
          onlyBundle: false,
        },
        banner: {
          js: "#!/usr/bin/env node\n",
        },
        // Each owner kind's state shape hash, the key of its stored snapshots (`EngineStore`): read
        // from the server's types when the pack runs, so no other command of this config pays for it.
        inputOptions: (options) => ({
          ...options,
          transform: {
            ...options.transform,
            define: {
              ...options.transform?.define,
              __MATE_STATE_SHAPES__: JSON.stringify(stateShapeHashes(repositoryRoot)),
            },
          },
        }),
      },
      {
        // What runs on the person's own computer (`src/zerops/computer/host/main.ts`): one file that
        // stands alone, handed over as it is.
        entry: { "computer-program": "src/zerops/computer/host/main.ts" },
        loader: { ".tgz": "base64" },
        // The computer has no node_modules: whatever the program uses is in its one file.
        deps: {
          alwaysBundle: ["ws"],
          neverBundle: ["bufferutil", "utf-8-validate"],
          onlyBundle: false,
        },
        outDir: "dist",
        clean: false,
        plugins: [recordPackInputs(repositoryRoot, "computer-program")],
      },
    ],
    // A unit that reads the host program loads its Mac app as a file, not as source.
    assetsInclude: ["**/*.tgz"],
    test: {
      // CI distributes whole files over its shards by measured duration, longest first.
      sequence: { sequencer: SpreadShardSequencer },
      projects: [
        {
          extends: true,
          test: {
            name: "unit",
            include: ["src/**/*.unit.test.ts"],
            // Units stay inside the process (docs/testing-rules.md), so they share workers and run in parallel.
            isolate: false,
            fileParallelism: true,
          },
        },
        {
          extends: true,
          test: {
            name: "suite",
            // Appended to the root exclude list, which mergeConfig concatenates.
            exclude: ["**/*.unit.test.ts"],
            // The server suite exercises sqlite, git, temp worktrees, and orchestration
            // runtimes heavily. Running files in parallel introduces load-sensitive flakes.
            fileParallelism: false,
            // Appended to the root setup, which mergeConfig concatenates.
            setupFiles: ["./src/testUtils/gitConfig.setup.ts"],
            // Server integration tests exercise sqlite, git, and orchestration together.
            // Under package-wide runs they can exceed the default budget on loaded CI hosts.
            hookTimeout: 120_000,
            testTimeout: 120_000,
          },
        },
      ],
    },
  }),
);
