import { expect, it } from "vite-plus/test";

import { releaseEndedEvents, releaseLiveAt, landedReleases } from "./releaseEnded.ts";
import type { HqJob } from "./hq/environments.ts";
import type { otherVersions } from "./serviceRun.ts";
import { productionRelease, productionTurnNotes, releaseEndedWords } from "./projectFlow.ts";
import { releaseRow, type FlowReleaseRow } from "./release.ts";

type Services = Parameters<typeof otherVersions>[0];
const endedOf = (releases: ReadonlyArray<FlowReleaseRow>, services: Services = []) =>
  releaseEndedEvents(releases, services);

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
  const events = endedOf([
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

// witness: packages/client-runtime/src/zerops/releaseEnded.ts | release.failure?.uncreated?.services ?? [] → failure.services
it("ZV-ENDED-CAUSE: A release that failed says first the service it could not create, else the services that did not deploy, a created one included, and names what production still ran; breaks: a release whose new service could not be created blames the deploys HQ refused because of it, or a failed build of a created one reads could not be created", () => {
  const live = release("v0.1.0", {});
  const cause = (over: Partial<FlowReleaseRow>) =>
    endedOf([release("v0.1.1", { standing: "failed", ...over }), live]).find(
      ({ outcome }) => outcome === "failed",
    );
  const parts = [
    { service: "cache", word: "failed", why: "quota", job: "1" },
    { service: "app", word: "refused", why: null, job: "2" },
  ];
  const failed = (services: ReadonlyArray<string>, why: string) => ({
    word: "failed" as const,
    at: null,
    why,
    parts: services.map((service) => ({ service, why })),
    failed: services,
    uncreated: null,
    over: false,
    last: true,
  });
  const created = cause({
    parts,
    effects: [{ kind: "create", service: "cache", state: "failed" }],
    failure: {
      ...failed(["app"], "quota"),
      uncreated: { services: ["cache"], state: "failed", reason: "quota" },
    },
  });
  const deployed = cause({
    effects: [{ kind: "create", service: "app", state: "done" }],
    parts: [{ service: "app", word: "failed", why: "npm ci exited 1", job: "2" }],
    failedEntries: live.entries,
    failure: failed(["app"], "npm ci exited 1"),
  });
  expect(
    [created, deployed].map((event) => [event?.outcome, event?.cause, event?.stillRuns]),
  ).toEqual([
    ["failed", "cache could not be created", "v0.1.0"],
    ["failed", "app did not deploy", "v0.1.0"],
  ]);
});

// witness: packages/client-runtime/src/zerops/releaseEnded.ts | : { runsOfIt: runs } → : { runsOfIt: [] }
it("ZV-PART-TOLD: A Mate hears which services of a half-failed first release production runs, that none does only where HQ says so, and neither where HQ says nothing; breaks: it is told nothing runs there while its api does", () => {
  const ended = (over: Partial<FlowReleaseRow>) => releaseRow(release("v0.1.0", over), undefined);
  const told = (over: Partial<FlowReleaseRow>) =>
    productionTurnNotes(
      undefined,
      "2026-11-30T07:00:00Z",
      endedOf([
        ended({
          standing: "failed",
          failure: {
            word: "failed",
            at: "2026-11-30T09:05:00Z",
            why: "web failed",
            parts: [],
            failed: ["web"],
            uncreated: null,
            over: false,
            last: true,
          },
          ...over,
        }),
      ]),
    ).join(" ");
  const part = (service: string, word: string) => ({ service, word, why: null, job: null });
  expect(
    told({
      entries: ["api", "web"].map((service) => ({ service, commit: "a".repeat(40) })),
      parts: [part("api", "live"), part("web", "failed")],
    }),
  ).toContain("Of v0.1.0, production runs api.");
  expect(told({ parts: [part("app", "failed")] })).toContain("Nothing of it runs there.");
  const silent: ReadonlyArray<Partial<FlowReleaseRow>> = [
    {},
    { parts: [part("api", "not_known"), part("web", "failed")] },
    { pushed: true, parts: [part("app", "failed")] },
  ];
  for (const over of silent) expect(told(over)).not.toMatch(/runs/u);
});

// witness: packages/client-runtime/src/zerops/releaseEnded.ts | ran.filter((service) => !byHand.has(service)); → ran;
it("ZV-PART-BYHAND: Of a half-failed release a Mate hears only the services production runs it on still, not one a person has since put another version on; breaks: it is told production runs the release's api, which somebody replaced", () => {
  const live: HqJob = {
    id: "1",
    kind: "deploy",
    service: "api",
    sha: "a".repeat(40),
    ref: "v0.1.0",
    state: "live",
    cause: "release",
    reason: null,
    appVersionId: "ours",
    processId: null,
    requestedBy: null,
    at: "2026-11-30T09:00:00Z",
    endedAt: "2026-11-30T09:04:00Z",
    supersededBy: null,
  };
  const api = (activeVersionId: string) => ({
    hostname: "api",
    activeVersionId,
    appVersionName: "main ccccccc",
    deploy: { latest: live, live },
  });
  const runs = (live: ReadonlyArray<string>, activeVersionId: string) => {
    const part = (service: string, word: string) => ({ service, word, why: null, job: null });
    const failed = release("v0.1.0", {
      standing: "failed",
      entries: [...live, "web"].map((service) => ({ service, commit: "a".repeat(40) })),
      parts: [...live.map((service) => part(service, "live")), part("web", "failed")],
      failure: {
        word: "failed",
        at: "2026-11-30T09:05:00Z",
        why: "web failed",
        parts: [],
        failed: ["web"],
        uncreated: null,
        over: false,
        last: true,
      },
    });
    return endedOf([releaseRow(failed)], [api(activeVersionId)])[0]?.runsOfIt;
  };
  expect(runs(["api", "worker"], "ours")).toEqual(["api", "worker"]);
  expect(runs(["api", "worker"], "by-hand")).toEqual(["worker"]);
  // The version put there by hand may hold the same commit: nothing is said of it.
  expect(runs(["api"], "by-hand")).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/releaseEnded.ts | releases.find(recordedLive) → releases.find((row) => row.standing === "live")
it("ZV-RECORDED-TOLD: A Mate hears which release Production was left on where a half-failed release or a version put there by hand leaves nothing confirmed; breaks: it is told nothing runs there", () => {
  const held = release("v0.1.0", {
    standing: "was_live",
    standingAt: "2026-11-30T08:10:00Z",
    receipt: { label: "Went live", line: "v0.1.0 went live." },
  });
  const half = release("v0.1.1", {
    standing: "failed",
    taggedAt: "2026-11-30T09:00:00Z",
    failure: {
      word: "failed",
      at: "2026-11-30T09:05:00Z",
      why: "web failed",
      parts: [],
      failed: ["web"],
      uncreated: null,
      over: false,
      last: true,
    },
  });
  const ended = endedOf([half, held]);
  expect(ended.find(({ outcome }) => outcome === "failed")?.stillRuns).toBe("v0.1.0");
  const live = productionRelease({ releases: [held], environments: [] });
  expect(live?.tag).toBe("v0.1.0");
  if (live === undefined) return;
  const told = productionTurnNotes({ ...live, address: undefined }, "2026-11-30T08:00:00Z", ended);
  expect(told).toHaveLength(2);
  expect(told[0]).toContain("v0.1.0 is live on production");
  expect(told[1]).toContain("Production still runs v0.1.0.");
});

// witness: packages/client-runtime/src/zerops/projectFlow.ts | live === undefined || live.pushed === true) → live === undefined)
it("ZV-PUSHED-NOT-LIVE: A release pushed to a Git production reads as pushed in the conversation and its Mate is not told it is live; breaks: a Mate sends a person to an app nobody deployed", () => {
  const made = release("v0.1.0", { pushed: true });
  expect(endedOf([made]).map(releaseEndedWords)).toEqual(["v0.1.0 was pushed"]);
  expect(productionRelease({ releases: [made], environments: [] })).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/projectFlow.ts | Date.parse(live.liveAt ?? live.taggedAt) > spoke → Date.parse(live.taggedAt) > spoke
it("ZV-TOLD-LANDED: A Mate that spoke while a release was on its way is told once it is live; breaks: a Mate that answered between the press and the landing never hears its work went live", () => {
  const live = productionRelease({
    releases: [
      release("v0.1.1", {
        taggedAt: "2026-11-30T08:00:00Z",
        standingAt: "2026-11-30T08:03:00Z",
      }),
    ],
    environments: [],
  });
  if (live === undefined) throw new Error("Expected a live release");
  const told = (since: string) =>
    productionTurnNotes({ ...live, address: undefined }, since).length;
  expect([told("2026-11-30T08:02:00Z"), told("2026-11-30T08:04:00Z")]).toEqual([1, 0]);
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
      endedOf([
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
