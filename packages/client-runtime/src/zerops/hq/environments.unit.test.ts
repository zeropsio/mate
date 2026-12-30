import { expect, it } from "vite-plus/test";

import { gitEnvironment } from "../../data/__fixtures__/hqWire.ts";
import { briefJobs } from "../../data/families/hqAppDeliveries.ts";
import { gitDeliveryOf } from "../gitDelivery.ts";
import { deployStand } from "./deployEnd.ts";
import {
  type HqJob,
  jobInFlight,
  jobsByService,
  readNavigationEnvironments,
} from "./environments.ts";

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
  services: [
    {
      service: "api",
      latest: { ...job, id: "2", service: "api", state: "live", endedAt: "2026-12-19T08:00:00Z" },
      live: { ...job, id: "2", service: "api", state: "live", endedAt: "2026-12-19T08:00:00Z" },
    },
    {
      service: "web",
      latest: { ...job, id: "4", service: "web", state: "building", endedAt: null },
      live: { ...job, id: "3", service: "web", state: "live", endedAt: "2026-12-19T09:00:00Z" },
    },
  ],
  inFlight: true,
  creationsFailed: [],
};

// witness: packages/client-runtime/src/zerops/hq/environments.ts | ? { ...environment, ...NO_BRIEF } → ? { ...environment, ...NO_BRIEF, jobs: [] }
it("HQE-BRIEF: Navigation reads a Zerops environment's jobs from HQ's brief and a Git one's from its push jobs; breaks: the menu and cards lose each service's newest and live deploy, or a Git environment reads as never pushed", () => {
  const { environments, unread } = readNavigationEnvironments([stage, gitEnvironment]);
  expect(unread).toEqual([]);
  const [zerops, git] = environments;
  expect(zerops).toMatchObject({
    services: stage.services,
    delta: null,
    inFlight: true,
    creationsFailed: [],
  });
  // Each service's newest and live job, newest first.
  expect(briefJobs(zerops!).map(({ id }) => id)).toEqual(["4", "3", "2"]);
  expect(git).toMatchObject({ services: [], delta: null, inFlight: false, creationsFailed: [] });
  expect(briefJobs(git!)).toEqual(gitEnvironment.jobs);
});

// witness: packages/shared/src/hqDeploys.ts | state: forwardCompatibleLiterals([ → state: Schema.Literals([
it("HQE-NEWWORD: A deploy in words newer than this build leaves its environment readable: that job is unknown, neither under way, failed nor live, and the service beside it stands as it did; breaks: HQ adds one state or cause and the whole Stage reads as unreadable until everyone reloads", () => {
  const [api, web] = stage.services;
  const newer = { ...web!.latest, state: "held", cause: "schedule", deployKey: "rotated" };
  const { environments, unread } = readNavigationEnvironments([
    { ...stage, services: [api, { ...web, latest: newer }] },
  ]);
  expect(unread).toEqual([]);
  const read = jobsByService({ jobs: briefJobs(environments[0]!) as ReadonlyArray<HqJob> });
  const held = read.get("web")!;
  expect(held.latest).toMatchObject({ state: "unknown", cause: "unknown", deployKey: "unknown" });
  expect([jobInFlight(held.latest), deployStand(held.latest), held.live?.id]).toEqual([
    false,
    "unknown",
    "3",
  ]);
  expect(read.get("api")?.latest.state).toBe("live");
});

// witness: packages/shared/src/hqDeploys.ts | const HqPushState = forwardCompatibleLiterals([ → const HqPushState = Schema.Literals([
it("HQE-PUSH-STATE: An unfamiliar push state leaves the environment readable without confirming a push or suggesting an action", () => {
  const [push] = gitEnvironment.jobs;
  for (const state of ["held", "live"]) {
    const { environments, unread } = readNavigationEnvironments([
      { ...gitEnvironment, jobs: [{ ...push, state }] },
    ]);
    expect(unread).toEqual([]);
    const git = environments[0]!;
    const jobs = briefJobs(git);
    expect(jobs).toMatchObject([{ id: push.id, state: "unknown" }]);
    const delivery = gitDeliveryOf({ ...git, jobs })!;
    expect(delivery.lastPushed.has(push.service)).toBe(false);
    expect(delivery.nextAction).toBe("");
  }
});

// witness: packages/client-runtime/src/zerops/hq/deployEnd.ts | job.verifiedVersionId != null ? "live" : "unknown" → "unknown"
it("HQE-RUNS-UNSETTLED: A deploy whose subdomain alone stayed unresolved is the code its service runs, one HQ never saw run is not; breaks: the Stage's page and the release review name the code before it", () => {
  const web = { ...job, service: "web", endedAt: "2026-12-19T10:05:00Z" } as const;
  const unseen: HqJob = { ...web, id: "10", state: "unresolved", verifiedVersionId: null };
  const unsettled: HqJob = { ...web, id: "9", state: "unresolved", verifiedVersionId: "v9" };
  const live: HqJob = { ...web, id: "8", state: "live" };
  expect(jobsByService({ jobs: [unseen, unsettled, live] }).get("web")).toEqual({
    latest: unseen,
    live: unsettled,
  });
});

// witness: packages/client-runtime/src/zerops/hq/environments.ts | latest: replaced ? job : held.latest, → latest: held.latest,
it("HQE-MOVED-BACK: A service moved back to earlier code has that code's deploy for its newest, not the one it replaced; breaks: the failure of the code it wants is hidden and nobody can run it again", () => {
  const web = { ...job, service: "web", endedAt: "2026-12-19T10:05:00Z" } as const;
  const back: HqJob = { ...web, id: "9", state: "failed" };
  const replaced: HqJob = { ...web, id: "10", state: "superseded", supersededBy: "9" };
  const live: HqJob = { ...web, id: "8", state: "live" };
  expect(jobsByService({ jobs: [replaced, back, live] }).get("web")).toEqual({
    latest: back,
    live,
  });
});
