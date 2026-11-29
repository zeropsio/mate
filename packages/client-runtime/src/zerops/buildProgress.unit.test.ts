import { expect, it } from "vite-plus/test";
import { buildProgress } from "./buildProgress.ts";
import { sitesStandingLiterals as L } from "./standingLiterals.ts";

// witness: packages/client-runtime/src/zerops/buildProgress.ts | phaseOrder[left.phase] - phaseOrder[right.phase] → phaseOrder[right.phase] - phaseOrder[left.phase]
it("ZV248: Preview build steps follow HQ's part order and the build, deploy, health order within each part; breaks: a part's deploy step is drawn before its build", () => {
  const { steps } = L.building.change.previewBuild;
  expect(buildProgress(steps).map(({ part, phase, state }) => [part, phase, state])).toEqual([
    ["web", "build", "passed"],
    ["web", "deploy", "started"],
    ["api", "build", "passed"],
    ["api", "deploy", "passed"],
    ["api", "health", "passed"],
  ]);
  expect(buildProgress(undefined)).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/buildProgress.ts | if (failed) return { ...step, state: "queued" as const }; → if (failed) return step;
it("ZV249: A Preview build marks its first failed step and shows no later step as done; breaks: a step after the failed one shows as done", () => {
  const { steps } = L.unpassed.change.previewBuild;
  expect(buildProgress(steps).map(({ part, phase, state }) => [part, phase, state])).toEqual([
    ["web", "build", "passed"],
    ["web", "deploy", "passed"],
    ["web", "health", "failed"],
    ["api", "build", "queued"],
    ["api", "deploy", "queued"],
    ["api", "health", "queued"],
  ]);
});
