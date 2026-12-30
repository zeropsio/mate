import { expect, it } from "vite-plus/test";

import type { HqJob } from "./hq/environments.ts";
import { otherVersions, otherVersionWords, runCommit, serviceRun } from "./serviceRun.ts";

const job = (over: Partial<HqJob>): HqJob => ({
  id: "1",
  kind: "deploy",
  service: "web",
  sha: "a".repeat(40),
  ref: null,
  state: "live",
  cause: "merge",
  reason: null,
  appVersionId: "v1",
  processId: null,
  requestedBy: null,
  at: "2026-12-29T08:00:00Z",
  endedAt: "2026-12-29T08:05:00Z",
  supersededBy: null,
  ...over,
});

// witness: packages/client-runtime/src/zerops/serviceRun.ts | if (run.kind !== "by-hand") return []; → if (run.kind !== "by-hand" || run.last.appVersionId === null) return [];
it("ZV-VERIFIED: A version comparison names the last verified version without claiming who deployed it", () => {
  const live = job({ appVersionId: null, verifiedVersionId: "v1" });
  for (const [appVersionName, comparison] of [
    ["main bbbbbbb", "web runs bbbbbbb, not aaaaaaa"],
    [undefined, "web runs another version than aaaaaaa"],
  ] as const) {
    const service = {
      hostname: "web",
      activeVersionId: "v2",
      appVersionName,
      deploy: { latest: live, live },
    };
    expect(otherVersionWords(otherVersions([service]))).toBe(
      `${comparison}, the last version recorded as live`,
    );
  }
});

// witness: packages/client-runtime/src/zerops/serviceRun.ts | if (active === null) return { kind: "nothing", last: live }; → if (active === null) return { kind: "untold" };
it("ZV-SERVICERUN: What a service runs is told from Zerops' active version beside HQ's deploys; breaks: a version somebody put back by hand reads as Mate's on some screens", () => {
  const live = job({});
  const newer = (state: HqJob["state"], appVersionId: string | null = "v2") =>
    job({ id: "2", sha: "b".repeat(40), state, appVersionId });
  const run = (
    activeVersionId: string | null | undefined,
    latest: HqJob = live,
    put: HqJob | null = live,
  ) =>
    serviceRun({
      activeVersionId,
      appVersionName: "main ccccccc",
      deploy: { latest, live: put },
    });
  expect(run(undefined)).toEqual({ kind: "recorded", job: live });
  expect(run(undefined, newer("failed"), null)).toEqual({ kind: "untold" });
  expect(run("v1")).toEqual({ kind: "ours", job: live });
  expect(run("v1", newer("building"))).toEqual({ kind: "ours", job: live });
  const already = job({ appVersionId: null, verifiedVersionId: "v1" });
  expect(run("v1", already, already)).toEqual({ kind: "ours", job: already });
  expect(run("v9", newer("building"))).toEqual({ kind: "moving" });
  expect(run("v9", newer("unknown"))).toEqual({ kind: "moving" });
  expect(run("v2", newer("unresolved"))).toEqual({ kind: "moving" });
  expect(run(null, newer("unresolved", null)).kind).toBe("nothing");
  expect(run(null)).toEqual({ kind: "nothing", last: live });
  expect(run("v9", newer("failed"), null)).toEqual({ kind: "untold" });
  expect(run("v9", live, job({ appVersionId: null }))).toEqual({ kind: "untold" });
  const byHand = run("v9");
  expect(byHand).toMatchObject({ kind: "by-hand", label: "ccccccc", sha: "ccccccc", last: live });
  expect([byHand, run("v1"), run(undefined), run(null)].map(runCommit)).toEqual([
    "ccccccc",
    live.sha,
    live.sha,
    undefined,
  ]);
});
