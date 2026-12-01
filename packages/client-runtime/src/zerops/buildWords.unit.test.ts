import { expect, it } from "vite-plus/test";

import { buildStepWords } from "./buildWords.ts";

// witness: packages/client-runtime/src/zerops/buildWords.ts | return step.reason ? `${step.part} failed: ${step.reason}` : `${step.part} failed`; → return `${step.part} failed`;
it("ZV414: Build steps use the release dialog labels and keep the failed service and its reason together", () => {
  expect(buildStepWords({ state: "queued" })).toBe("Queued");
  expect(buildStepWords({ state: "building" })).toBe("Building…");
  expect(buildStepWords({ state: "live" })).toBe("Deployed");
  expect(buildStepWords({ state: "failed", part: "web", reason: "dependency unavailable" })).toBe(
    "web failed: dependency unavailable",
  );
});
