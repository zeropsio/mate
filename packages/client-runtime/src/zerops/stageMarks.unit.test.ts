import { expect, it } from "vite-plus/test";

import type { HqJob } from "./hq/environments.ts";
import { changeOnStage } from "./stageMarks.ts";

const merge = "a".repeat(40);
const job = {
  id: "newest",
  kind: "deploy",
  service: "web",
  sha: "b".repeat(40),
  ref: merge,
  cause: "merge",
  reason: "the stage key expired",
  appVersionId: null,
  processId: null,
  requestedBy: null,
  at: "2026-11-28T10:00:00Z",
  endedAt: null,
  supersededBy: null,
} as const satisfies Omit<HqJob, "state">;

// witness: packages/client-runtime/src/zerops/stageMarks.ts | sameSha(job.sha ?? undefined, sha) || sameSha(job.ref ?? undefined, sha)), → sameSha(job.sha ?? undefined, sha)),
it("ZV415: A merged change's Stage reads the newest matching deploy per stage service and keeps any failure's reason", () => {
  const old = { ...job, id: "old", state: "failed" } as const;
  const other = { ...job, id: "other", ref: "c".repeat(40), state: "failed" } as const;
  const production = { tier: "production", jobs: [old] } as const;
  const cases = [
    ["queued", { kind: "waiting", reason: { kind: "queued" } }],
    ["submitting", { kind: "building", step: { part: "web", phase: "build" } }],
    ["building", { kind: "building", step: { part: "web", phase: "build" } }],
    ["live", { kind: "live" }],
    ["failed", { kind: "failed", reason: job.reason }],
    ["refused", { kind: "failed", reason: job.reason }],
  ] as const;
  for (const [state, expected] of cases) {
    const newest = { ...job, state };
    const stage = { tier: "stage", jobs: [other, newest, old] } as const;
    expect(changeOnStage({ repos: [{ mergedSha: merge }] }, [production, stage])).toMatchObject({
      ...expected,
      job: newest,
    });
  }

  const live = { ...job, state: "live", sha: merge, ref: null } as const;
  const refused = { ...job, id: "api", service: "api", state: "refused" } as const;
  expect(
    changeOnStage({ repos: [{ mergedSha: merge }] }, [{ tier: "stage", jobs: [live, refused] }]),
  ).toMatchObject({ kind: "failed", job: refused, reason: refused.reason });
  expect(changeOnStage({ repos: [{ mergedSha: null }] }, [production])).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/stageMarks.ts | for (let remaining = jobs.length; job !== undefined && remaining > 0; remaining--) { → for (let remaining = 1; job !== undefined && remaining > 0; remaining--) {
it("ZV472: A Stage deploy replaced more than once takes the standing of its final replacement.", () => {
  const replacement = { ...job, ref: null, state: "building" } as const;
  const middle = {
    ...job,
    id: "middle",
    ref: null,
    state: "superseded",
    supersededBy: replacement.id,
  } as const;
  const old = { ...job, id: "old", sha: merge, state: "superseded" } as const;
  const direct = { ...old, supersededBy: replacement.id };
  const indirect = { ...old, supersededBy: middle.id };
  for (const jobs of [
    [replacement, direct],
    [replacement, middle, indirect],
  ]) {
    expect(
      changeOnStage({ repos: [{ mergedSha: merge }] }, [{ tier: "stage", jobs }], "current"),
    ).toMatchObject({
      kind: "building",
    });
  }
});

// witness: packages/client-runtime/src/zerops/stageMarks.ts | job = jobs.slice(0, jobs.indexOf(job)).find(({ id }) => id === successor); → job = jobs.find(({ id }) => id === successor) ?? jobs.at(0);
it("ZV473: A Stage deploy whose replacement is absent from that environment has no standing.", () => {
  const unrelated = { ...job, ref: null, state: "live" } as const;
  const replacement = { ...unrelated, id: "replacement" };
  const old = {
    ...job,
    id: "old",
    sha: merge,
    state: "superseded",
    supersededBy: replacement.id,
  } as const;
  const stage = { tier: "stage", jobs: [unrelated, old] } as const;
  const otherStage = { tier: "stage", jobs: [replacement] } as const;
  expect(changeOnStage({ repos: [{ mergedSha: merge }] }, [stage, otherStage])).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/stageMarks.ts | if (current !== undefined && current.get(part)?.deploy?.latest.id !== state.job.id) continue; → if (current !== undefined && current.get(part) === undefined) continue;
it("ZV475: A Stage failure belongs to history once another deploy is current on that service.", () => {
  const current = { ...job, id: "current", ref: null, state: "live" } as const;
  const failed = { ...job, sha: merge, state: "failed" } as const;
  const stage = { tier: "stage", jobs: [current, failed] } as const;
  expect(changeOnStage({ repos: [{ mergedSha: merge }] }, [stage])).toMatchObject({
    kind: "failed",
  });
  expect(changeOnStage({ repos: [{ mergedSha: merge }] }, [stage], "current")).toBeUndefined();
  expect(
    changeOnStage({ repos: [{ mergedSha: merge }] }, [stage], "current-merge"),
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/stageMarks.ts | standingJobs({ jobs: deploys }); → new Map([...jobsByService({ jobs: deploys })].map(([part, deploy]) => [part, { deploy }]));
it("ZV-LEFT-CURRENT: Once a Stage is back on what it runs, the menu says that change is on Stage and the failure of the one it left only in that one's history; breaks: a Stage back on its live code still shows a failure beside it", () => {
  const live = { ...job, id: "live", ref: null, sha: "c".repeat(40), state: "live" } as const;
  const failed = { ...job, ref: null, sha: merge, state: "failed", left: true } as const;
  const stage = { tier: "stage", jobs: [failed, live] } as const;
  const back = { repos: [{ mergedSha: live.sha }] };
  const left = { repos: [{ mergedSha: merge }] };
  expect([
    changeOnStage(back, [stage], "current")?.kind,
    changeOnStage(left, [stage], "current")?.kind,
    changeOnStage(left, [stage])?.kind,
  ]).toEqual(["live", undefined, "failed"]);
});

// witness: packages/client-runtime/src/zerops/stageMarks.ts | jobs.slice(0, jobs.indexOf(job)).find( → jobs.find(
it("ZV-MOVED-BACK: A change whose Stage deploy gave way to earlier code has no standing there; breaks: the earlier code's deploy is said to be the change's.", () => {
  const back = { ...job, id: "back", ref: null, state: "live" } as const;
  const replaced = {
    ...job,
    id: "replaced",
    sha: merge,
    state: "superseded",
    supersededBy: back.id,
  } as const;
  const stage = { tier: "stage", jobs: [replaced, back] } as const;
  expect(changeOnStage({ repos: [{ mergedSha: merge }] }, [stage], "current")).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/stageMarks.ts | "not-known": 3, → "not-known": 1,
it("ZV-STAGE-UNKNOWN: An unresolved merge outweighs a build on another Stage service, and a failure outweighs both.", () => {
  const unseen = { ...job, state: "unresolved" } as const;
  const building = { ...job, id: "api", service: "api", state: "building" } as const;
  const failed = { ...job, id: "db", service: "db", state: "failed" } as const;
  const stage = (...jobs: HqJob[]) =>
    changeOnStage({ repos: [{ mergedSha: merge }] }, [{ tier: "stage", jobs }]);
  expect(stage(unseen)).toEqual({ kind: "not-known", job: unseen });
  expect(stage(building, unseen)).toEqual({ kind: "not-known", job: unseen });
  expect(stage(unseen, building, failed)).toMatchObject({ kind: "failed", job: failed });
});

// witness: packages/client-runtime/src/zerops/stageMarks.ts | deploys.indexOf(live) < deploys.indexOf(state.job) → false
it("ZV-UNKNOWN-SETTLED: A Stage deploy whose end nobody saw is not known until a newer deploy of its service goes live, and one that failed after it settles nothing; breaks: a change the Stage runs through a later merge still reads as not known", () => {
  const unseen = { ...job, sha: merge, ref: null, state: "unresolved" } as const;
  const later = { ...job, id: "later", ref: null } as const;
  const kind = (...jobs: ReadonlyArray<HqJob>) =>
    changeOnStage({ repos: [{ mergedSha: merge }] }, [{ tier: "stage", jobs }])?.kind;
  expect([
    kind(unseen),
    kind({ ...later, state: "live" }, unseen),
    kind({ ...later, state: "failed" }, unseen),
    kind(unseen, { ...later, state: "live" }),
    kind({ ...later, service: "api", state: "live" }, unseen),
  ]).toEqual(["not-known", undefined, "not-known", "not-known", "not-known"]);
});

// witness: packages/client-runtime/src/zerops/stageMarks.ts | environment.gone?.includes(part) === true → false
it("ZV-STAGE-GONE: A change is not on Stage in a service that is gone, nor of an end not known there; its other service and a failure still speak; breaks: a service removed in Zerops still reads on Stage", () => {
  const web = { ...job, id: "web", service: "web", sha: merge, ref: null, state: "live" } as const;
  const api = { ...web, id: "api", service: "api" } as const;
  const kind = (gone: ReadonlyArray<string>, ...jobs: ReadonlyArray<HqJob>) =>
    changeOnStage({ repos: [{ mergedSha: merge }] }, [{ tier: "stage", jobs, gone }])?.kind;
  expect([
    kind(["web"], web),
    kind(["web"], { ...web, state: "unresolved" }),
    kind(["web"], web, api),
    kind(["web"], { ...web, state: "failed" }),
    kind([], web),
  ]).toEqual([undefined, undefined, "live", "failed", "live"]);
});
