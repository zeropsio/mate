import { expect, it } from "vite-plus/test";

import { releaseEndedEvents, releaseLiveAt, landedReleases } from "./releaseEnded.ts";
import { productionRelease, productionTurnNotes, releaseEndedWords } from "./projectFlow.ts";
import type { FlowReleaseRow } from "./release.ts";

const release = (tag: string, over: Partial<FlowReleaseRow>): FlowReleaseRow => ({
  effects: [],
  tags: [],
  tag,
  taggedAt: "2026-11-30T08:00:00.000Z",
  detail: undefined,
  line: "",
  verdict: "approved",
  standing: "live",
  parts: [],
  word: "",
  rollBack: false,
  failedEntries: [],
  entries: [{ service: "app", commit: "a".repeat(40) }],
  ...over,
});

// witness: packages/client-runtime/src/zerops/releaseEnded.ts |     if (releaseWentLive(standing)) { →     if (standing === "live") {
it("ZV384: The conversation can replay a release that was live, each at the moment HQ says it went live, names the target of a completed rollback, and says nothing of one on its way or not known; breaks: a superseded release is dated by its tag, or an unknown end is told as a failure", () => {
  const events = releaseEndedEvents([
    release("v0.1.4", { standing: "rolling" }),
    release("v0.1.3", { standing: "not_known" }),
    release("v0.1.2", { standingAt: "2026-11-30T08:40:00.000Z", rollbackOf: "v0.1.0" }),
    release("v0.1.1", { standing: "was_live", standingAt: "2026-11-30T08:10:00.000Z" }),
  ]);
  expect(events.map((event) => [releaseEndedWords(event), event.endedAt])).toEqual([
    ["v0.1.1 went live", "2026-11-30T08:10:00.000Z"],
    ["Rolled back to v0.1.0", "2026-11-30T08:40:00.000Z"],
  ]);
});

// witness: packages/client-runtime/src/zerops/releaseEnded.ts |     word === "failed" && →     word === "refused" &&
it("ZV-ENDED-CAUSE: A release that failed says first the service it could not create, else the services that did not deploy, and names what production still ran; breaks: a release whose new service could not be created blames the deploys HQ refused because of it", () => {
  const live = release("v0.1.0", {});
  const cause = (over: Partial<FlowReleaseRow>) =>
    releaseEndedEvents([release("v0.1.1", { standing: "failed", ...over }), live]).find(
      ({ outcome }) => outcome === "failed",
    );
  const parts = [
    { service: "cache", word: "failed", why: "quota", job: "1" },
    { service: "app", word: "refused", why: "not created", job: "2" },
  ];
  const created = cause({ parts, effects: [{ kind: "create", service: "cache" }] });
  const deployed = cause({
    parts: [{ service: "app", word: "failed", why: "npm ci exited 1", job: "2" }],
    failedEntries: live.entries,
  });
  expect(
    [created, deployed].map((event) => [event?.outcome, event?.cause, event?.stillRuns]),
  ).toEqual([
    ["failed", "cache could not be created", "v0.1.0"],
    ["failed", "app did not deploy", "v0.1.0"],
  ]);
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

// witness: packages/client-runtime/src/zerops/releaseEnded.ts |         ...(standingAt === undefined ? {} : { liveAt: standingAt }), →         liveAt: standingAt ?? taggedAt,
it("ZV-LIVEAT: A release production runs went live when HQ says, and at no known moment where HQ says none, whatever a newer release does; breaks: Production reads Live v0.1.10 since the moment HQ made v0.1.10", () => {
  const at = (standingAt: string | undefined) =>
    releaseLiveAt(
      releaseEndedEvents([
        release("v0.1.11", { standing: "failed", standingAt: "2026-12-17T11:03:00.000Z" }),
        release("v0.1.10", { standingAt }),
      ]),
      "v0.1.10",
    );
  expect([at("2026-12-17T09:04:00.000Z"), at(undefined)]).toEqual([
    "2026-12-17T09:04:00.000Z",
    undefined,
  ]);
});

// witness: packages/client-runtime/src/zerops/releaseEnded.ts |     .filter(({ standing }) => releaseWentLive(standing)) →     .filter(({ standing }) => standing !== "failed")
it("ZV-HISTORYFROM: The releases a change's history is read from are the ones that went live, oldest first and each at its own moment, never one still on its way, failed, refused or not known; breaks: a change reads Rolled back while the roll back still deploys", () => {
  const history = (took: ReadonlyArray<number>, removed: ReadonlyArray<number> = []) => ({
    ranges: [],
    changes: took.map((number) => ({ number, title: `#${String(number)}` })),
    removed: removed.map((number) => ({ number, title: `#${String(number)}` })),
    commitCount: took.length,
    outsideCommitCount: 0,
  });
  const at = "2026-12-19T23:40:00Z";
  const releases = [
    { tag: "v0.1.29", standing: "rolling", standingAt: at, history: history([], [40]) },
    { tag: "v0.1.28", standing: "live", standingAt: at, history: history([40]) },
    { tag: "v0.1.27", standing: "failed", history: history([38]) },
    { tag: "v0.1.26", standing: "refused", history: history([36]) },
    { tag: "v0.1.25", standing: "was_live", history: history([35]) },
    { tag: "v0.1.24", standing: "not_known", history: history([34]) },
  ] as const;
  expect(landedReleases(releases)).toEqual([
    { tag: "v0.1.25", took: [35], removed: [] },
    { tag: "v0.1.28", at, took: [40], removed: [] },
  ]);
});
