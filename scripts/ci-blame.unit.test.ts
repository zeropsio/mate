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
it("GA14: A release verifies the triggering main CI run by ID or finds its source's main CI run among the latest 300 repository runs", () => {
  const repository = "zeropsio/mate";
  const triggeringSha = "b63aa448ce3cc46e1660ccdbd58e40f2da5f57b5";
  const lastEligibleSha = "7dad11c4be757f0cde373a9f12424a9663919a34";
  const firstIneligibleSha = "4b865b9823246756cdff9c5fb9020811440a9ddb";

  expect(releaseVerdict(recordedApi, repository, triggeringSha, "46927003466")).toEqual({
    runId: 46927003466,
  });
  expect(releaseVerdict(recordedApi, repository, lastEligibleSha)).toEqual({ runId: 46437846718 });
  expect(releaseVerdict(recordedApi, repository, firstIneligibleSha)).toHaveProperty("refusal");
  expect(releaseVerdict(recordedApi, repository, lastEligibleSha, "46927003466")).toHaveProperty(
    "refusal",
  );
});
