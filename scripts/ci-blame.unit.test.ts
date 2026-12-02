import { expect, it } from "vite-plus/test";
import recording from "./__fixtures__/release-ci.json" with { type: "json" };
import { releaseVerdict } from "./ci-blame.ts";

const responses: Readonly<Record<string, unknown>> = recording.responses;

function recordedApi<T>(endpoint: string): T {
  const response = responses[endpoint];
  if (response === undefined) throw new Error(`unrecorded GitHub response for ${endpoint}`);
  return response as T;
}

// witness: scripts/ci-blame.ts | if (run || runs.length < ciRunPageSize) break; → if (run || runs.length <= ciRunPageSize) break;
it("GA14: A release verifies the triggering main CI run by ID or searches the latest 100 main CI runs for its source", () => {
  const repository = "zeropsio/mate";
  const triggeringSha = "b63aa448ce3cc46e1660ccdbd58e40f2da5f57b5";
  const lastEligibleSha = "ef4d1afc357df240d5df177f9718668dbab4ce8e";
  const firstIneligibleSha = "ce1883984f06f9f4c8c75bded56c30b7a8389e77";

  expect(releaseVerdict(recordedApi, repository, triggeringSha, "46927003466")).toEqual({
    runId: 46927003466,
  });
  expect(releaseVerdict(recordedApi, repository, lastEligibleSha)).toEqual({ runId: 46523593468 });
  expect(releaseVerdict(recordedApi, repository, firstIneligibleSha)).toHaveProperty("refusal");
  expect(releaseVerdict(recordedApi, repository, lastEligibleSha, "46927003466")).toHaveProperty(
    "refusal",
  );
});
