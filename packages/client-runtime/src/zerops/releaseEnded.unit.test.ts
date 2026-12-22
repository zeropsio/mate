import { expect, it } from "vite-plus/test";

import { releaseEndedEvents, releaseLiveAt, landedReleases } from "./releaseEnded.ts";
import { productionRelease, productionTurnNotes, releaseEndedWords } from "./projectFlow.ts";
import type { FlowReleaseRow } from "./release.ts";

// witness: packages/client-runtime/src/zerops/releaseEnded.ts | release.entries.every(({ service, commit }) => landed.get(service)?.sha === commit) → release.entries.some(({ service, commit }) => landed.get(service)?.sha === commit)
it("ZV384: The conversation can replay a superseded release when successful deploy receipts cover every released entry, and names the target of a completed rollback", () => {
  const old: FlowReleaseRow = {
    effects: [],
    tags: [],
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
    "Rolled back to v0.1.0",
  ]);
  const events = releaseEndedEvents({ ...read, jobs });
  expect(events.map(releaseEndedWords)).toEqual(["v0.1.1 went live", "Rolled back to v0.1.0"]);
  expect(events[0]?.endedAt).toBe(jobs[0]?.endedAt);
});

// witness: packages/client-runtime/src/zerops/projectFlow.ts | rollbackOf: live.rollbackOf, → rollbackOf: undefined,
it("ZV394: A Mate's next turn hears which production version was restored by a rollback and the release that restored it", () => {
  const tag = "v0.1.2";
  const rollbackOf = "v0.1.0";
  const live = productionRelease({
    releases: [{ tag, taggedAt: "2026-11-30T08:30:00Z", standing: "live", rollbackOf }],
    environments: [],
  });
  if (live === undefined) throw new Error("Expected a live release");
  const address = "https://shop.example.test";
  const notes = productionTurnNotes({ ...live, address }, "2026-11-30T08:25:00Z");
  expect(notes).toHaveLength(1);
  expect(notes[0]).toContain(rollbackOf);
  expect(notes[0]).toContain(tag);
  expect(notes[0]).toContain(address);
});

// witness: packages/client-runtime/src/zerops/releaseEnded.ts | const liveAt = historicalEnd ?? rolloutEnd(tag) ?? deploysEnd; → const liveAt = historicalEnd ?? rolloutEnd(tag) ?? deploysEnd ?? taggedAt;
it("ZV-LIVEAT: A release Production runs went live when its own rollout ended, else when its own deploys of every entry it lists ended, and at no known moment otherwise, whatever a newer release's rollout does; breaks: while v0.1.11 rolls, or after it failed, Production reads Live v0.1.10 since the moment HQ made v0.1.10", () => {
  const live: FlowReleaseRow = {
    effects: [],
    tags: [],
    tag: "v0.1.10",
    taggedAt: "2026-12-17T09:00:00.000Z",
    detail: undefined,
    line: "",
    verdict: "approved",
    standing: "live",
    word: "Live",
    rollBack: false,
    failedEntries: [],
    entries: [{ service: "app", commit: "a".repeat(40) }],
  };
  const pressed = {
    ...live,
    tag: "v0.1.11",
    taggedAt: "2026-12-17T11:00:00.000Z",
    standing: undefined,
  };
  const deployed = {
    kind: "deploy",
    cause: "release",
    ref: "v0.1.10",
    service: "app",
    sha: "a".repeat(40),
    state: "live",
    endedAt: "2026-12-17T09:04:00.000Z",
  } as const;
  const at = (
    jobs: ReadonlyArray<typeof deployed>,
    rollout: { readonly tag: string; readonly endedAt: string | null },
  ) =>
    releaseLiveAt(
      releaseEndedEvents({
        releases: [pressed, live],
        failureOf: () => undefined,
        creations: [],
        jobs,
        rollout,
      }),
      "v0.1.10",
    );
  expect([
    at([deployed], { tag: "v0.1.10", endedAt: "2026-12-17T09:05:00.000Z" }),
    at([deployed], { tag: "v0.1.11", endedAt: null }),
    at([deployed], { tag: "v0.1.11", endedAt: "2026-12-17T11:03:00.000Z" }),
    at([], { tag: "v0.1.11", endedAt: null }),
    at([{ ...deployed, sha: "b".repeat(40) }], { tag: "v0.1.11", endedAt: null }),
  ]).toEqual([
    "2026-12-17T09:05:00.000Z",
    "2026-12-17T09:04:00.000Z",
    "2026-12-17T09:04:00.000Z",
    undefined,
    undefined,
  ]);
});

// witness: packages/client-runtime/src/zerops/releaseEnded.ts | .slice(liveAt) → .slice(0)
it("ZV-HISTORYFROM: The releases a change's history is read from are the one Production runs and the approved ones before it that did not fail, never a newer one still on its way; breaks: a change reads Rolled back while the roll back still deploys", () => {
  const history = (took: ReadonlyArray<number>, removed: ReadonlyArray<number> = []) => ({
    ranges: [],
    changes: took.map((number) => ({ number, title: `#${String(number)}` })),
    removed: removed.map((number) => ({ number, title: `#${String(number)}` })),
    commitCount: took.length,
    outsideCommitCount: 0,
  });
  const releases = [
    { tag: "v0.1.29", verdict: "approved", standing: undefined, history: history([], [40]) },
    { tag: "v0.1.28", verdict: "approved", standing: "live", history: history([40]) },
    { tag: "v0.1.27", verdict: "approved", standing: "deploy-failed", history: history([38]) },
    { tag: "v0.1.26", verdict: "refused", standing: undefined, history: history([36]) },
    { tag: "v0.1.25", verdict: "approved", standing: undefined, history: history([35]) },
  ] as const;
  const ended = [{ tag: "v0.1.28", outcome: "live", liveAt: "2026-12-19T23:40:00Z" }] as const;
  expect(landedReleases(releases, ended)).toEqual([
    { tag: "v0.1.25", took: [35], removed: [] },
    { tag: "v0.1.28", at: "2026-12-19T23:40:00Z", took: [40], removed: [] },
  ]);
});
