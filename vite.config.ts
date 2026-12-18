import "vite-plus/test/config";
import GateTimingReporter from "./scripts/gate-timing-reporter.ts";
import { checkReporters } from "./scripts/lib/check-reporter.ts";
import { defineConfig } from "vite-plus";
import * as NodeURL from "node:url";
import { useTestScratchRoot } from "./scripts/lib/test-scratch-root.ts";

/** Import restrictions every file keeps. */
const RESTRICTED_IMPORT_PATHS = [
  {
    name: "@t3tools/client-runtime",
    message:
      "Import from an explicit @t3tools/client-runtime/* subpath. The package has no root export.",
  },
  {
    name: "@pierre/diffs/react",
    importNames: ["CodeView"],
    message: "Use StyledDiffCodeView so web diff surfaces share styling and virtualized geometry.",
  },
  {
    name: "@anthropic-ai/claude-agent-sdk",
    allowTypeImports: true,
    message:
      "Load the SDK with import() where it runs: evaluating it costs a one-core Mate about 0.25 s of CPU, which a server start does not need.",
  },
];

/**
 * The cva functions behind components/ui exports. They style a foreign element to look
 * like a Button or Toggle, which bypasses the component's variants; render the component
 * instead (`render={<Button …/>}`, or `SelectButton` for a picker trigger).
 */
const RESTRICTED_UI_VARIANT_PATTERNS = [
  {
    group: ["**/components/ui/*", "**/ui/*", "./ui/*"],
    importNames: ["buttonVariants", "toggleVariants", "badgeVariants", "selectTriggerVariants"],
    message:
      "Render the components/ui export instead of borrowing its class recipe (render={<Button …/>}, SelectButton, ToggleGroup).",
  },
];

useTestScratchRoot(process.env);

export default defineConfig({
  assetsInclude: ["**/*.wasm"],
  resolve: {
    alias: {
      "~": NodeURL.fileURLToPath(new URL("./apps/web/src", import.meta.url)),
    },
  },
  test: {
    reporters: [...checkReporters(process.env), new GateTimingReporter()],
    env: { VITE_HQ_ORIGIN: "https://hq.example.test" },
    environment: "node",
    // A workspace whose dependencies bring their own `typescript` (madge in `scripts`) resolves
    // vite-plus's optional peer to it and gets a vite-plus of its own. Left external,
    // @effect/vitest then loads that copy's vitest, a second one with no running suite, when its
    // tests run from the root. Inlined, its `vite-plus/test` import is the runner's own.
    server: { deps: { inline: ["@effect/vitest"] } },
    exclude: [
      "**/.repos/**",
      "**/node_modules/**",
      "**/dist/**",
      "**/dist-electron/**",
      "**/.{idea,git,cache,output,temp}/**",
      // Agents work in throwaway worktrees under `.claude/worktrees`. They
      // hold a whole second copy of this repository and no `node_modules`,
      // so a run from the root collected each test twice and failed the copy
      // on an import it could not resolve.
      "**/.claude/worktrees/**",
      "**/.plans/**",
    ],
    hookTimeout: 60_000,
    testTimeout: 60_000,
    // Tables declare tests through `it.each(rows)("$title", …)`: the title is the row's whole sentence.
    taskTitleValueFormatTruncate: Number.MAX_SAFE_INTEGER,
    globalSetup: [
      NodeURL.fileURLToPath(
        new URL("./packages/shared/src/testing/longTempDir.ts", import.meta.url),
      ),
    ],
  },
  staged: {
    // Formatter only for now — no lint or typecheck on commit.
    "*": "vp fmt --no-error-on-unmatched-pattern",
  },
  fmt: {
    ignorePatterns: [
      ".reference",
      ".repos/**",
      // Throwaway agent worktrees hold a whole second copy of the repository,
      // a fetched `.repos` included. CI checks out a clean tree and never sees
      // them; a repo-wide run here walked into them and died before analysis.
      ".claude/worktrees/**",
      ".alchemy",
      "dist",
      "dist-electron",
      "node_modules",
      "pnpm-lock.yaml",
      "*.tsbuildinfo",
      "**/routeTree.gen.ts",
      "apps/mobile/android/**",
      "apps/mobile/ios/**",
      "apps/web/src/lib/vendor/qrcodegen.ts",
      // The Import zone is upstream's bytes, pinned by imported.lock (fork.md §3.1); the
      // formatter would reflow lines upstream's formatter left long.
      "packages/effect-codex-app-server/**",
      "packages/effect-acp/**",
      // zcp's contract fixtures are zcp's bytes; scripts/sync-zcp-fixtures.ts is their only
      // writer and records each file's sha256 in their SOURCE.json.
      "packages/client-runtime/src/zerops/fixtures/zcp/**",
      // Keep producer recordings byte-for-byte as supplied.
      "packages/client-runtime/src/data/__fixtures__/recordings/**",
      // Each guard exception occupies a single line.
      "oxlint-plugin-t3code/exceptions/*.json",
      "apps/mobile/uniwind-types.d.ts",
      "*.icon/**",
    ],
    sortPackageJson: {},
    overrides: [
      {
        files: [".devcontainer/devcontainer.json"],
        options: {
          trailingComma: "none",
        },
      },
    ],
  },
  lint: {
    ignorePatterns: [
      ".repos",
      ".repos/**",
      ".claude/worktrees/**",
      "dist",
      "dist-electron",
      "node_modules",
      "pnpm-lock.yaml",
      "*.tsbuildinfo",
      "**/routeTree.gen.ts",
      "apps/mobile/android/**",
      "apps/mobile/ios/**",
      "apps/mobile/uniwind-types.d.ts",
    ],
    plugins: ["eslint", "oxc", "react", "unicorn", "typescript"],
    jsPlugins: ["./oxlint-plugin-t3code/index.ts"],
    categories: {
      correctness: "warn",
      suspicious: "warn",
      perf: "warn",
    },
    rules: {
      "unicorn/no-array-sort": "off",
      "unicorn/consistent-function-scoping": "off",
      "oxc/no-map-spread": "off",
      "react-in-jsx-scope": "off",
      "react-hooks/exhaustive-deps": "off",
      "eslint/no-shadow": "off",
      "eslint/no-await-in-loop": "off",
      "eslint/no-underscore-dangle": "off",
      "typescript/consistent-return": "off",
      "typescript/no-base-to-string": "off",
      "typescript/no-duplicate-type-constituents": "off",
      "typescript/no-floating-promises": "off",
      "typescript/no-implied-eval": "off",
      "typescript/no-meaningless-void-operator": "off",
      "typescript/no-redundant-type-constituents": "off",
      "typescript/no-unnecessary-boolean-literal-compare": "off",
      "typescript/no-unnecessary-type-conversion": "off",
      "typescript/no-unnecessary-type-arguments": "off",
      "typescript/no-unnecessary-type-assertion": "off",
      "typescript/no-unnecessary-type-parameters": "off",
      "typescript/no-unsafe-type-assertion": "off",
      "typescript/await-thenable": "off",
      "typescript/require-array-sort-compare": "off",
      "typescript/restrict-template-expressions": "off",
      "typescript/unbound-method": "off",
      "eslint/no-restricted-imports": ["error", { paths: RESTRICTED_IMPORT_PATHS }],
      // verbatimModuleSyntax keeps `import { type A } from "m"` as `import "m"`: a module that a file
      // reads only for types would still load and run with it.
      "typescript/no-import-type-side-effects": "error",
      "eslint/no-unused-vars": "error",
      "t3code/no-allowed-fold": "error",
      "t3code/no-environment-as-project": "error",
      "t3code/no-failure-to-empty": "error",
      "t3code/no-frame-per-tick": "error",
      "t3code/no-global-process-runtime": "error",
      "t3code/no-infinite-motion": "error",
      "t3code/no-inline-schema-compile": "warn",
      "t3code/no-legacy-vocabulary": "error",
      "t3code/no-manual-effect-runtime-in-tests": "error",
      "t3code/no-native-title-tooltip": "error",
      "t3code/no-tooltip-repeat": "error",
      "t3code/no-raw-controls": "error",
      "t3code/prefer-item-grounds": "error",
      "t3code/prefer-failure": "error",
      "t3code/prefer-code-block": "error",
      "t3code/no-hand-popup": "error",
      "t3code/prefer-marks": "error",
      "t3code/prefer-meter": "error",
      "t3code/page-title-is-page-header": "error",
      "t3code/kit-module-shown": "error",
      "t3code/surface-in-flow": "error",
      "t3code/flow-renders-only": "error",
      "t3code/prefer-text": "error",
      "t3code/no-sized-slot-icon": "error",
      "t3code/no-hand-drawn-box": "error",
      "t3code/no-hand-drawn-rules": "error",
      "t3code/no-test-in-loop": "error",
      "t3code/no-platform-globals": "error",
      "t3code/no-remote-data-in-browser-storage": "error",
      "t3code/no-remote-io-outside-data-layer": "error",
      "t3code/no-upward-components-import": "error",
      "t3code/no-upward-data-import": "error",
      "t3code/reduced-motion-home": "error",
      "t3code/protected-roots-render-only": "error",
      "t3code/known-value-in-runtime": "error",
      "t3code/owner-map": "error",
      "t3code/zerops-runtime-zones": "error",
      "t3code/route-nesting": "error",
      "t3code/crew-boundary": "error",
      "t3code/ported-zone-boundary": "error",
      "t3code/zcp-verb-list": "error",
      "t3code/no-old-product-name": "error",
      "t3code/no-basename-collision": "error",
      "t3code/engine-boundary": "error",
      "t3code/engine-domain-pure": "error",
      "t3code/run-admission-door": "error",
      "t3code/no-arbitrary-values": "error",
      "t3code/no-restyle": "error",
      "t3code/no-legacy-notice-api": "error",
      "t3code/no-legacy-notice-policy": "error",
      "t3code/no-retired-mechanism": "error",
      "t3code/no-hq-session-code": "error",
      "t3code/no-unknown-classes": "error",
      "t3code/no-unguarded-storage-write": "error",
      "t3code/stored-state-owner": "error",
      "t3code/clipboard-owner": "error",
      "t3code/failure-words-owner": "error",
      "t3code/notice-door": "error",
      "t3code/date-words-owner": "error",
      "t3code/list-words-owner": "error",
      "t3code/tone-meaning": "error",
      "t3code/clock-owner": "error",
      "t3code/account-memory-owner": "error",
      "t3code/confirm-owner": "error",
      "t3code/no-unscoped-has": "error",
      "t3code/require-static-classes": "error",
      "t3code/no-theme-escape-hatches": "error",
      "t3code/namespace-node-imports": "error",
      "t3code/prefer-catch-tags": "error",
    },
    overrides: [
      {
        // The Import zone is upstream's bytes (imported.lock): its tests change with a re-import.
        files: ["packages/effect-acp/**", "packages/effect-codex-app-server/**"],
        rules: { "t3code/no-test-in-loop": "off" },
      },
      {
        files: ["apps/web/src/**"],
        excludeFiles: ["apps/web/src/components/ui/**"],
        rules: {
          "eslint/no-restricted-imports": [
            "error",
            { paths: RESTRICTED_IMPORT_PATHS, patterns: RESTRICTED_UI_VARIANT_PATTERNS },
          ],
        },
      },
      {
        // Shared client code must not call APIs missing from Hermes. Our ESNext
        // TypeScript target accepts them even when they would crash mobile at launch.
        // Tests run on Node and are exempt.
        files: [
          "apps/mobile/src/**",
          "packages/client-runtime/src/**",
          "packages/contracts/src/**",
          "packages/shared/src/**",
        ],
        excludeFiles: ["**/*.test.ts", "**/*.test.tsx"],
        rules: {
          "t3code/no-hermes-unsupported-apis": "error",
          // Its toReversed() suggestion is exactly what Hermes lacks.
          "unicorn/no-array-reverse": "off",
        },
      },
      {
        // Unused bindings found when no-unused-vars became an error: this list only shrinks;
        // a card that deletes a file's dead bindings removes its line.
        files: [
          "apps/mobile/src/features/connection/ConnectionEnvironmentRow.tsx",
          "apps/server/src/engine/store/EngineStore.ts",
          "apps/server/src/provider/Layers/CodexAdapter.ts",
          "apps/server/src/spi/openCodeThreadProfile.ts",
          "apps/server/src/testUtils/waitForFileContent.ts",
          "apps/server/src/vcs/GitVcsDriver.ts",
          "apps/server/src/zerops/registerZeropsRpc.ts",
          "apps/web/src/components/PersistentThreadTerminals.tsx",
          "apps/web/src/components/ThreadTerminalDrawer.tsx",
          "apps/web/src/components/chat/ComposerPendingApprovalPanel.tsx",
          "apps/web/src/components/settings/TaskSourcesSettings.tsx",
          "apps/web/src/components/usage/UsagePage.tsx",
          "apps/web/src/components/zerops/ZeropsDataPanel.tsx",
          "apps/web/src/components/zerops/ZeropsProjectRow.logic.ts",
          "apps/web/src/components/zerops/ZeropsProjectsPage.tsx",
          "apps/web/src/design/arrivalHarness.tsx",
          "apps/web/src/design/resultFixtures.tsx",
          "apps/web/src/state/sourceControl.ts",
          "apps/web/src/zerops/zeropsContainers.ts",
          "packages/shared/src/qrCode.ts",
        ],
        rules: { "eslint/no-unused-vars": "warn" },
      },
    ],
    options: {
      // Revisit once Oxlint's tsgolint path can integrate with @effect/tsgo diagnostics.
      typeAware: false,
      typeCheck: false,
    },
  },
});
