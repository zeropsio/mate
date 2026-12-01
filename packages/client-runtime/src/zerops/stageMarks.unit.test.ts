import { expect, it } from "vite-plus/test";

import type { HqJob } from "./hq/environments.ts";
import { changeOnStage } from "./stageMarks.ts";

// witness: packages/client-runtime/src/zerops/stageMarks.ts | (sameSha(job.sha ?? undefined, sha) || sameSha(job.ref ?? undefined, sha)), → sameSha(job.sha ?? undefined, sha),
it("ZV415: A merged change's Stage reads the newest matching deploy per stage service and keeps any failure's reason", () => {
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
    expect(changeOnStage({ mergedSha: merge }, [production, stage])).toMatchObject({
      ...expected,
      job: newest,
    });
  }

  const live = { ...job, state: "live", sha: merge, ref: null } as const;
  const refused = { ...job, id: "api", service: "api", state: "refused" } as const;
  expect(
    changeOnStage({ mergeCommitSha: merge }, [{ tier: "stage", jobs: [live, refused] }]),
  ).toMatchObject({ kind: "failed", job: refused, reason: refused.reason });
  expect(changeOnStage({ mergedSha: null }, [production])).toBeUndefined();
  for (const state of ["skipped", "superseded", "unresolved"] as const) {
    const stage = { tier: "stage", jobs: [{ ...job, state }] } as const;
    expect(changeOnStage({ mergedSha: merge }, [production, stage])).toBeUndefined();
  }
});
