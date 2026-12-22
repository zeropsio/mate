import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import type { HqNavigationEnvironment, HqNavigationJob } from "@t3tools/shared/hqStream";
import { expect, it } from "vite-plus/test";

import { canonicalEnvironmentRowInputsOf } from "./groupDeploys.ts";

// witness: packages/client-runtime/src/zerops/groupDeploys.ts | job.state === "refused" ? { refused: true } : {} → job.state === "failed" ? { refused: true } : {}
it("ZV188: A release's creation HQ refused is told apart from one Zerops failed or left unresolved, by HQ's job state alone; breaks: a person is told Zerops could not create a service HQ never asked Zerops for.", () => {
  const job: HqNavigationJob = {
    id: "job-1",
    kind: "delta",
    service: null,
    sha: null,
    state: "refused",
    cause: "release",
    ref: "v0.1.0",
    reason: "The setup is missing",
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: "2026-11-25T21:13:49Z",
    endedAt: "2026-11-25T21:13:49Z",
    supersededBy: null,
    services: ["app"],
  };
  const environment: HqNavigationEnvironment = {
    id: HqEnvironmentId.make("production"),
    target: { kind: "zerops", projectId: ProjectId.make("project") },
    tier: "production",
    name: "production",
    sources: ["release"],
    order: 1,
    keyHeld: true,
    keyInvalid: false,
    jobs: [],
    release: null,
    birth: null,
  };
  const rows = [
    ["refused", { state: "failed", refused: true }],
    ["failed", { state: "failed" }],
    ["unresolved", { state: "failed" }],
    ["live", { state: "created" }],
  ] as const;
  for (const [state, expected] of rows) {
    const [row] = canonicalEnvironmentRowInputsOf({
      environments: [{ ...environment, jobs: [{ ...job, state }] }],
      projectNames: new Map(),
      services: [],
      versions: new Map(),
    });
    expect(row?.releaseCreations).toEqual([
      {
        tag: "v0.1.0",
        ...expected,
        reason: "The setup is missing",
        services: ["app"],
        at: "2026-11-25T21:13:49Z",
        endedAt: "2026-11-25T21:13:49Z",
      },
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/groupDeploys.ts |       const releaseJobs = environment.jobs.filter((job) => named.has(job.id)); →       const releaseJobs = environment.jobs.filter((job) => job.cause === "release");
it("ZV-RELEASE-JOBS: A production's release reads the jobs HQ names for it, by id, a Run again HQ reads in place of its failed deploy included, and no job HQ does not name or the environment no longer lists; breaks: a release sheet keeps the first failure after Run again, or draws a job of another release", () => {
  const job = (
    id: string,
    service: string,
    cause: HqNavigationJob["cause"],
    state: HqNavigationJob["state"],
  ): HqNavigationJob => ({
    id,
    kind: "deploy",
    service,
    sha: "a".repeat(40),
    state,
    cause,
    ref: cause === "release" ? "v1.4.0" : null,
    reason: null,
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: "2026-12-17T11:39:00Z",
    endedAt: null,
    supersededBy: null,
  });
  const jobs = [
    job("41", "api", "release", "failed"),
    job("42", "web", "release", "live"),
    job("43", "api", "run_again", "building"),
    job("44", "worker", "release", "live"),
  ];
  const environment: HqNavigationEnvironment = {
    id: HqEnvironmentId.make("production"),
    target: { kind: "zerops", projectId: ProjectId.make("project") },
    tier: "production",
    name: "production",
    sources: ["release"],
    order: 1,
    keyHeld: true,
    keyInvalid: false,
    jobs,
    release: {
      id: "7",
      tag: "v1.4.0",
      endedAt: null,
      leftOut: [],
      jobs: ["42", "43", "45"],
      requestedBy: "user-1",
      state: "rolling",
      failed: [],
      steps: [],
    },
    birth: null,
  };
  const read = (release: HqNavigationEnvironment["release"]) =>
    canonicalEnvironmentRowInputsOf({
      environments: [{ ...environment, release }],
      projectNames: new Map(),
      services: [],
      versions: new Map(),
    })[0]?.releaseJobs?.map(({ id }) => id);
  expect(read(environment.release)).toEqual(["42", "43"]);
  expect(read(environment.release === null ? null : { ...environment.release, jobs: [] })).toBe(
    undefined,
  );
});
