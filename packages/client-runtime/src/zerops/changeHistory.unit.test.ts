import { expect, it } from "vite-plus/test";

import { stageNoticeEvidence, stageNoticePlacement } from "./__fixtures__/changeNotices.ts";
import { changeHistory, changeLiveRelease } from "./changeHistory.ts";

const reader = {
  mateName: "Wren",
  userId: "dana",
  person: (id: string) => (id === "ada" ? "Ada K." : undefined),
};

// witness: packages/client-runtime/src/zerops/changeHistory.ts | .sort((left, right) => left.number - right.number) → .sort((left, right) => right.number - left.number)
it("ZV494: A change's history lists only the steps that happened, oldest first: each version accepted, its merge, Stage taking it or not, and the release it went live in, each with the time and the person HQ recorded and no time where HQ recorded none; breaks: the history reads newest first, guesses a time, or tells a step that never happened", () => {
  const { failed: merged } = stageNoticeEvidence.changes;
  const { failed: job } = stageNoticeEvidence.jobs;
  const first = { number: 1, acceptedAt: "2026-01-15T08:10:00.000Z", acceptedBy: "dana" };
  const second = { number: 2, acceptedAt: "2026-01-15T08:16:00.000Z", byRule: true };
  const change = { ...merged, versions: [second, first] };
  const steps = changeHistory({
    change,
    reader,
    placement: stageNoticePlacement([job]),
    release: "live",
    live: { tag: "v0.1.0" },
  });
  expect(steps.map(({ key, at, tone }) => ({ key, at, tone }))).toEqual([
    { key: "accepted:1", at: first.acceptedAt, tone: "done" },
    { key: "accepted:2", at: second.acceptedAt, tone: "done" },
    { key: "merged", at: merged.mergedAt, tone: "done" },
    { key: "stage", at: job.endedAt, tone: "failed" },
    { key: "live", at: undefined, tone: "live" },
  ]);
  expect(steps[0]?.words).toContain("you");
  expect(steps[2]?.words).toContain("Ada K.");
  expect(steps[3]?.words).toContain(job.reason);
  expect(steps[4]?.words).toContain("v0.1.0");
  expect(
    changeHistory({ change: { ...change, state: "open", mergedAt: null }, reader }).map(
      ({ key }) => key,
    ),
  ).toEqual(["accepted:1", "accepted:2"]);
});

// witness: packages/client-runtime/src/zerops/changeHistory.ts | event.outcome === "live" && landed.get(event.tag) === undefined → ended.length > 0 && landed.get(event.tag) === undefined
it("ZV502: A change keeps the tag of its landed release after a newer one while HQ places the change live", () => {
  const change = { repo: "web", number: 13, title: "Shorten the opening hours" };
  const other = { repo: "web", number: 15, title: "Update the address" };
  const history = { ranges: [], commitCount: 1, outsideCommitCount: 0 };
  const releases = [
    { tag: "v0.1.11", history: { ...history, changes: [change] } },
    { tag: "v0.1.10", history: { ...history, changes: [other] } },
    { tag: "v0.1.9", history: { ...history, changes: [change] } },
  ];
  const firstLiveAt = "2026-12-03T07:18:46Z";
  const environments = [
    { release: { tag: "v0.1.10", landed: true, endedAt: "2026-12-03T07:26:52Z" } },
  ];
  const ended = [
    { tag: "v0.1.11", outcome: "failed", endedAt: "2026-12-03T07:30:12Z" },
    { tag: "v0.1.9", outcome: "live", endedAt: firstLiveAt },
  ] as const;
  expect(changeLiveRelease(change, releases, environments, ended, "live")).toEqual({
    tag: "v0.1.9",
    at: firstLiveAt,
  });
  expect(changeLiveRelease(change, releases, environments, ended, "waiting")).toBeUndefined();
});
