import { expect, it } from "vite-plus/test";

import { releaseEndedEvents } from "./releaseEnded.ts";
import { releaseEndedWords } from "./projectFlow.ts";
import type { FlowReleaseRow } from "./release.ts";

// witness: packages/client-runtime/src/zerops/releaseEnded.ts | release.entries.every(({ service, commit }) => landed.get(service)?.sha === commit) → release.entries.some(({ service, commit }) => landed.get(service)?.sha === commit)
it("ZV+8: The conversation can replay a superseded release when successful deploy receipts cover every released entry, and names the target of a completed rollback", () => {
  const old: FlowReleaseRow = {
    tag: "v0.1.1",
    taggedAt: "2026-11-30T08:00:00.000Z",
    detail: undefined,
    line: "",
    verdict: "approved",
    standing: undefined,
    word: "Approved",
    rollBack: false,
    failedEntries: [],
    entries: [
      { service: "app", commit: "a".repeat(40) },
      { service: "api", commit: "b".repeat(40) },
    ],
  };
  const current = {
    ...old,
    tag: "v0.1.2",
    taggedAt: "2026-11-30T08:30:00.000Z",
    rollbackOf: "v0.1.0",
    standing: "live",
  } satisfies FlowReleaseRow;
  const jobs = old.entries.map(
    ({ service, commit }) =>
      ({
        kind: "deploy",
        cause: "release",
        ref: old.tag,
        service,
        sha: commit,
        state: "live",
        endedAt: "2026-11-30T08:10:00.000Z",
      }) as const,
  );
  const read = {
    releases: [current, old],
    failureOf: () => undefined,
    creations: [],
  };
  expect(releaseEndedEvents({ ...read, jobs: jobs.slice(0, 1) }).map(releaseEndedWords)).toEqual([
    "Rolled back to v0.1.0 as v0.1.2",
  ]);
  const events = releaseEndedEvents({ ...read, jobs });
  expect(events.map(releaseEndedWords)).toEqual([
    "v0.1.1 went live",
    "Rolled back to v0.1.0 as v0.1.2",
  ]);
  expect(events[0]?.endedAt).toBe(jobs[0]?.endedAt);
});
