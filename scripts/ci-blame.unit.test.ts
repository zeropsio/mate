import { expect, it } from "vite-plus/test";
import recording from "./__fixtures__/release-ci.json" with { type: "json" };
import { newestGreen, releaseVerdict } from "./ci-blame.ts";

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

// witness: scripts/ci-blame.ts | return { source: sha, runId: id }; → return triggered;
it("GA-WEB-NEWEST-GREEN: A web release started by an older commit's CI releases the newest main commit whose CI is green; breaks: when that run replaces a newer commit's waiting release, the newer commit stays off production until the next landing", () => {
  const ci = (id: number, head_sha: string, status = "completed") => ({
    id,
    head_sha,
    status,
    head_branch: "main",
    path: ".github/workflows/ci.yml",
  });
  const runs = [
    ci(5, "newer", "in_progress"),
    ci(4, "running", "in_progress"),
    ci(3, "red"),
    ci(1, "older"),
    ci(2, "newer"),
  ];
  const api = <T>(endpoint: string): T => {
    const jobs = /\/runs\/(\d+)\/jobs/u.exec(endpoint);
    if (jobs)
      return [{ name: "Release Smoke", conclusion: jobs[1] === "3" ? "failure" : "success" }] as T;
    const one = /\/runs\/(\d+)$/u.exec(endpoint);
    return (one ? runs.find((run) => String(run.id) === one[1]) : { workflow_runs: runs }) as T;
  };
  const pick = (newer: string[]) => newestGreen(api, "zeropsio/mate", "older", "1", newer);
  expect(pick(["unseen", "running", "red", "newer"])).toEqual({ source: "newer", runId: "2" });
  expect(pick(["running", "red"])).toEqual({ source: "older", runId: "1" });
  expect(pick([])).toEqual({ source: "older", runId: "1" });
});

// witness: scripts/ci-blame.ts | job.name === name || /^ \d+$/u.test(job.name.replace(name, "")) → job.name === name
it("GA-CI-SPLIT-RED: A refused release names the red part of a split CI job; breaks: a design state fails to draw and the refusal calls the whole job missing", () => {
  const sha = "a".repeat(40);
  const green = ["Check", "Check Guards", "Check Types", "Check Build", "Check Openings", "T1"];
  const jobs = [
    ...[...green, "Check Kit 1", "Check Kit 3"].map((name) => ({ name, conclusion: "success" })),
    { name: "Check Kit 2", conclusion: "failure" },
    { name: "Release Smoke", conclusion: "failure" },
  ];
  const run = {
    id: 1,
    path: ".github/workflows/ci.yml",
    head_branch: "main",
    head_sha: sha,
    status: "completed",
  };
  const api = <T>(endpoint: string): T => (endpoint.includes("/jobs") ? jobs : run) as T;
  expect(releaseVerdict(api, "zeropsio/mate", sha, "1")).toEqual({
    refusal: `source ${sha} main CI has required jobs not green: Check Kit 2 failure, Release Smoke failure`,
  });
});
