import { expect, it } from "vite-plus/test";

import { buildStepWords } from "./buildWords.ts";

// witness: packages/client-runtime/src/zerops/buildWords.ts | return step.reason ? `Failed: ${step.reason}` : "Failed"; → return "Failed";
it("ZV414: Build steps use the release dialog labels, a failed one with its reason, said beside the step that names its part", () => {
  expect(buildStepWords({ state: "queued" })).toBe("Queued");
  expect(buildStepWords({ state: "building" })).toBe("Building…");
  expect(buildStepWords({ state: "live" })).toBe("Deployed");
  expect(buildStepWords({ state: "failed", reason: "dependency unavailable" })).toBe(
    "Failed: dependency unavailable",
  );
});
