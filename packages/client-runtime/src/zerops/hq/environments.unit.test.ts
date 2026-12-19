import { expect, it } from "vite-plus/test";

import { gitEnvironment } from "../../data/__fixtures__/hqWire.ts";
import { briefJobs } from "../../data/families/hqAppDeliveries.ts";
import { readNavigationEnvironments } from "./environments.ts";

const job = {
  kind: "deploy",
  sha: "b".repeat(40),
  ref: null,
  cause: "merge",
  reason: null,
  appVersionId: null,
  processId: null,
  requestedBy: null,
  at: "2026-12-19T10:00:00Z",
  supersededBy: null,
} as const;
const { projectId: _projectId, jobs: _gitJobs, ...record } = gitEnvironment;
const stage = {
  ...record,
  id: "stage",
  tier: "stage",
  name: "Stage",
  target: { kind: "zerops", projectId: "project-stage" },
  jobs: [
    { ...job, id: "4", service: "web", state: "building", endedAt: null },
    { ...job, id: "3", service: "web", state: "live", endedAt: "2026-12-19T09:00:00Z" },
    { ...job, id: "2", service: "api", state: "live", endedAt: "2026-12-19T08:00:00Z" },
    { ...job, id: "1", service: "web", state: "live", endedAt: "2026-12-19T07:00:00Z" },
  ],
};

// witness: packages/client-runtime/src/zerops/hq/environments.ts | ...summaryOf(said, zeropsJobs), → ...summaryOf(said, []),
it("ZV-NAV-BRIEF: Navigation keeps an environment's jobs as HQ sends them, beside a Zerops one's brief; breaks: the menu and cards lose each service's newest and live deploy once HQ stops sending jobs", () => {
  const { environments, unread } = readNavigationEnvironments([stage, gitEnvironment]);
  expect(unread).toEqual([]);
  const [zerops, git] = environments;
  expect(zerops?.jobs).toEqual(stage.jobs);
  expect(zerops).toMatchObject({
    services: [
      { service: "api", latest: { id: "2" }, live: { id: "2" } },
      { service: "web", latest: { id: "4" }, live: { id: "3" } },
    ],
    delta: null,
    inFlight: true,
    creationsFailed: [],
  });
  // Each service's newest and live job, newest first: true, but not the history (job 1).
  const { jobs: _sent, ...brief } = zerops!;
  expect(briefJobs(brief).map(({ id }) => id)).toEqual(["4", "3", "2"]);
  expect(briefJobs(zerops!)).toEqual(stage.jobs);
  expect(git?.jobs).toEqual(gitEnvironment.jobs);
  expect(briefJobs(git!)).toEqual(gitEnvironment.jobs);
});

// witness: packages/client-runtime/src/zerops/hq/environments.ts | }) => ({ ...environment, ...summaryOf(said, undefined) }) as HqNavigationDeliveryEnvironment, → }) => ({ ...environment, ...summaryOf({}, undefined) }) as HqNavigationDeliveryEnvironment,
it("ZV-NAV-BRIEF-CUT: Navigation reads HQ's brief as it says it once a Zerops environment's jobs are cut; breaks: after wire 7 every environment reads as never deployed", () => {
  const { jobs: _jobs, ...cut } = stage;
  const latest = {
    ...job,
    id: "9",
    service: "web",
    state: "failed",
    endedAt: "2026-12-19T11:00:00Z",
  };
  const { environments } = readNavigationEnvironments([
    { ...cut, services: [{ service: "web", latest, live: null }] },
  ]);
  expect(environments).toMatchObject([
    {
      id: "stage",
      services: [{ latest: { id: "9" } }],
      delta: null,
      inFlight: false,
      creationsFailed: [],
    },
  ]);
  expect(briefJobs(environments[0]!).map(({ id }) => id)).toEqual(["9"]);
});
