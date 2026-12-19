import { HqChange } from "@t3tools/shared/hqChanges";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { recordedValue } from "../data/__fixtures__/recorded.ts";

import type { FlowReleaseRow } from "./release.ts";
import {
  releaseFacts,
  releaseFailure,
  releaseFollows,
  releaseOutcomeOf,
  releaseStarted,
} from "./releaseFacts.ts";
import { builtServices, rollbackFromHistories } from "./releaseRecorded.ts";

const TAGGED = "2026-11-01T08:00:00Z";

const row = (
  tag: string,
  standing: FlowReleaseRow["standing"],
  verdict: FlowReleaseRow["verdict"] = "approved",
): FlowReleaseRow => ({
  tag,
  verdict,
  detail: undefined,
  line: "",
  entries: [{ service: "api", commit: "a".repeat(40) }],
  taggedAt: TAGGED,
  standing,
  word: "",
  rollBack: false,
  failedEntries: [],
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts | ? input.releases.slice(0, at).find((entry) => entry.verdict !== "refused") → ? input.releases.slice(0, at)[0]
it("ZV148: A release HQ stopped following without landing reads unknown with its clock stopped, and a followed release ends when a newer, unrefused one sits above it", () => {
  const stall = { tag: "v0.1.1", state: "failed" as const, at: undefined, reasons: [] };
  const stalledRows = [row("v0.1.1", undefined), row("v0.1.0", "live")];
  const stalled = releaseFollows({
    made: "v0.1.1",
    held: undefined,
    press: { kind: "done" },
    inFlight: undefined,
    stalled: stall,
    suggestion: "v0.1.2",
    releases: stalledRows,
  });
  expect(stalled.ticking).toBe(false);
  expect(
    releaseOutcomeOf({
      tagged: stalled.tagged,
      releasing: stalled.releasing,
      stalled: stalled.stalled,
      superseded: stalled.superseded,
      reads: { environmentInputs: [], stalled: stall },
      pressing: false,
      tag: stalled.tag,
      clockMs: 0,
    }),
  ).toEqual({ kind: "stalled", at: TAGGED });

  const follow = (newer: FlowReleaseRow, inFlight: string | undefined) =>
    releaseFollows({
      made: "v0.1.1",
      held: undefined,
      press: { kind: "done" },
      inFlight,
      stalled: undefined,
      suggestion: "v0.1.3",
      releases: [newer, row("v0.1.1", undefined), row("v0.1.0", "live")],
    });
  const superseded = follow(row("v0.1.2", undefined), "v0.1.2");
  expect(superseded.superseded).toEqual({ by: "v0.1.2", live: "v0.1.0" });
  expect(superseded.ticking).toBe(false);
  expect(
    releaseOutcomeOf({
      tagged: superseded.tagged,
      releasing: superseded.releasing,
      stalled: superseded.stalled,
      superseded: superseded.superseded,
      reads: { environmentInputs: [], stalled: undefined },
      pressing: false,
      tag: superseded.tag,
      clockMs: 0,
    }),
  ).toEqual({ kind: "superseded", by: "v0.1.2", live: "v0.1.0" });

  const refused = follow(row("v0.1.2", undefined, "refused"), undefined);
  expect(refused.superseded).toBeUndefined();
  expect(refused.ticking).toBe(true);
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts | input.inFlight === tag || → input.inFlight === input.made ||
it("ZV-ONITSWAY: A release on its way that this review did not press, opened from production's line, a reload or another window, is followed on its way by its tag, even while the version offered next still names that tag; breaks: See progress on a first release shows its start form and judges its version against itself", () => {
  const follows = releaseFollows({
    made: undefined,
    held: undefined,
    press: { kind: "idle" },
    inFlight: "v0.1.0",
    stalled: undefined,
    suggestion: "v0.1.0",
    releases: [row("v0.1.0", undefined)],
  });
  expect({ tag: follows.tag, releasing: follows.releasing }).toEqual({
    tag: "v0.1.0",
    releasing: true,
  });
  expect(
    releaseOutcomeOf({
      tagged: follows.tagged,
      releasing: follows.releasing,
      stalled: follows.stalled,
      superseded: follows.superseded,
      reads: { environmentInputs: [], stalled: undefined },
      pressing: false,
      tag: follows.tag,
      clockMs: Date.parse(TAGGED) + 5_000,
    }).kind,
  ).toBe("releasing");
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts | const tag = input.made ?? pinned ?? onItsWay ?? input.suggestion; → const tag = input.made ?? pinned ?? input.inFlight ?? input.suggestion;
it("ZV-FAILEDNOTONWAY: A review opened afresh while a rollout read still names a release whose deploy failed is the next release's offer; breaks: a Mate's v0.1.1 proposal's Review release opens the failed v0.1.0", () => {
  const follows = releaseFollows({
    made: undefined,
    held: undefined,
    press: { kind: "idle" },
    inFlight: "v0.1.0",
    stalled: undefined,
    suggestion: "v0.1.1",
    releases: [row("v0.1.0", "deploy-failed")],
  });
  expect({ tag: follows.tag, releasing: follows.releasing }).toEqual({
    tag: "v0.1.1",
    releasing: false,
  });
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts | [entries.length === 1 ? reason : `${service}: ${reason}`] → [reason]
it("ZV584: A release whose deploys failed says each failed service's reason as its production rollout recorded it, whatever job the service ran since; breaks: Production says the release didn't go live with no Zerops error", () => {
  const sha = "b".repeat(40);
  const release: FlowReleaseRow = {
    ...row("v1.0.7", "deploy-failed"),
    entries: [
      { service: "api", commit: sha },
      { service: "web", commit: sha },
    ],
    failedEntries: [
      { service: "api", commit: sha },
      { service: "web", commit: sha },
    ],
  };
  const failure = releaseFailure(release, {
    environmentInputs: [
      {
        tier: "production",
        release: {
          id: "rollout-7",
          tag: "v1.0.7",
          state: "failed",
          endedAt: "2026-12-09T10:05:00Z",
          leftOut: [],
          failed: [
            { service: "api", sha, job: "41", state: "failed", reason: "build: npm ci exited 1" },
            { service: "web", sha, job: "42", state: "failed", reason: "deploy: port 3000 closed" },
          ],
        },
      },
    ],
    stalled: undefined,
  });
  expect(failure).toEqual({
    tag: "v1.0.7",
    kind: "deploy-failed",
    at: "2026-12-09T10:05:00Z",
    error: "api: build: npm ci exited 1; web: deploy: port 3000 closed",
    services: ["api", "web"],
  });
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts | at: tagged.taggedAt, → at: input.pressedAt ?? tagged.taggedAt,
it("ZV-STARTEDAT: A release or roll back reads as started when HQ made it, by whom it names, and before HQ lists it at this review's press; breaks: Roll back started reads the time the sheet was last drawn, after the later steps", () => {
  const personOf = (id: string) => (id === "u2" ? { id, name: "Rhea" } : undefined);
  const made = { taggedAt: "2026-12-11T11:00:39Z", by: "u1" };
  expect([
    releaseStarted({ tagged: made, pressedAt: "2026-12-11T11:00:41Z", viewer: "u1", personOf }),
    releaseStarted({ tagged: { ...made, by: "u2" }, pressedAt: undefined, viewer: "u1", personOf }),
    releaseStarted({
      tagged: undefined,
      pressedAt: "2026-12-11T11:00:38Z",
      viewer: "u1",
      personOf,
    }),
    releaseStarted({ tagged: undefined, pressedAt: undefined, viewer: "u1", personOf }),
  ]).toEqual([
    { at: "2026-12-11T11:00:39Z", by: "you" },
    { at: "2026-12-11T11:00:39Z", by: { id: "u2", name: "Rhea" } },
    { at: "2026-12-11T11:00:38Z", by: "you" },
    { at: undefined, by: undefined },
  ]);
});

// witness: packages/client-runtime/src/zerops/releaseRecorded.ts | if (made !== undefined) → if (made === null)
it("ZV-ROLLEDBACK: A finished roll back keeps saying what it took out of production and what it brought back, from its own release's history, as it said before the press; breaks: the sheet turns to Not known yet the moment the roll back lands", () => {
  const history = (changes: ReadonlyArray<{ number: number; title: string }>) => ({
    ranges: [],
    changes,
    commitCount: changes.length,
    outsideCommitCount: 0,
  });
  const six = { number: 6, title: "Opening hours" };
  const releases = [
    {
      tag: "v0.1.3",
      state: "approved",
      rollbackOf: "v0.1.1",
      history: { ...history([]), removed: [six] },
    },
    { tag: "v0.1.2", state: "approved", rollbackOf: null, history: history([six]) },
    { tag: "v0.1.1", state: "approved", rollbackOf: null, history: history([]) },
  ] as const;
  const before = rollbackFromHistories({ releases, live: "v0.1.2", target: "v0.1.1" });
  const after = rollbackFromHistories({ releases, live: "v0.1.3", target: "v0.1.1" });
  expect([before, after]).toEqual([
    { leaving: { state: "known", changes: [six] }, comingBack: { state: "known", changes: [] } },
    { leaving: { state: "known", changes: [six] }, comingBack: { state: "known", changes: [] } },
  ]);
});

// witness: packages/client-runtime/src/zerops/releaseRecorded.ts |     if (was !== undefined && was.on !== on) moved.delete(change.number); →     if (was !== undefined && was.on !== on) moved.set(change.number, { change, on });
it("ZV-BACK-ACROSS: A roll back across an earlier roll back and the release that put its changes back says at once what leaves and what comes back, from the releases' recorded histories; breaks: Leaves production and Comes back read Not known yet while Production lists the changes", () => {
  const history = (
    changes: ReadonlyArray<{ number: number; title: string }>,
    removed: ReadonlyArray<{ number: number; title: string }> = [],
  ) => ({ ranges: [], changes, removed, commitCount: changes.length, outsideCommitCount: 0 });
  const top = { number: 38, title: "Footer link" };
  const count = { number: 39, title: "Heading count" };
  const dropped = { number: 37, title: "Form hint" };
  const releases = [
    { tag: "v0.1.18", state: "approved", rollbackOf: null, history: history([top, count]) },
    {
      tag: "v0.1.17",
      state: "approved",
      rollbackOf: "v0.1.15",
      history: history([], [dropped, top, count]),
    },
    {
      tag: "v0.1.16",
      state: "approved",
      rollbackOf: null,
      history: history([dropped, top, count]),
    },
    { tag: "v0.1.15", state: "approved", rollbackOf: null, history: history([]) },
  ] as const;
  expect(rollbackFromHistories({ releases, live: "v0.1.18", target: "v0.1.15" })).toEqual({
    leaving: { state: "known", changes: [top, count] },
    comingBack: { state: "known", changes: [] },
  });
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts |   if (tagged !== undefined && live && input.deploying !== true && input.rolling !== true) →   if (tagged !== undefined && live && input.deploying !== true)
it("ZV-ROLLING-NOT-OUT: A release HQ still rolls out reads on its way, even where production already names its commits, and released once HQ's rollout of it ends; breaks: a sheet opened on a deploying release offers Roll back and says What went out", () => {
  const follows = (inFlight: string | undefined) =>
    releaseFollows({
      made: undefined,
      held: { tag: "v0.1.18" },
      press: { kind: "idle" },
      inFlight,
      stalled: undefined,
      suggestion: "v0.1.19",
      releases: [row("v0.1.18", "live"), row("v0.1.17", undefined)],
    });
  const outcome = (inFlight: string | undefined) => {
    const follow = follows(inFlight);
    return releaseOutcomeOf({
      tagged: follow.tagged,
      releasing: follow.releasing,
      stalled: follow.stalled,
      superseded: follow.superseded,
      reads: { environmentInputs: [], stalled: undefined },
      pressing: false,
      tag: follow.tag,
      clockMs: Date.parse(TAGGED),
      rolling: follow.rolling,
    }).kind;
  };
  expect([outcome("v0.1.18"), outcome(undefined)]).toEqual(["releasing", "released"]);
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts |   const live = input.releases.find((entry) => entry.standing === "live")?.tag; →   const live = input.releases.find((entry) => entry.standing === undefined)?.tag;
it("ZV-FROM-LIVE: A release replaces the release that stands live, the one every surface names as what production runs, even where an older release was the last to land by a rollout of its own; breaks: the sheet reads v1.0.6 -> v1.0.8 while the pill and Production say v1.0.7 runs", () => {
  const facts = releaseFacts({
    tag: "v1.0.8",
    releases: [row("v1.0.7", "live"), row("v1.0.6", undefined), row("v1.0.5", undefined)],
    contents: [],
    comparison: [],
    productionServices: ["api"],
  });
  expect(facts.replaces).toEqual({ kind: "release", tag: "v1.0.7" });
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts |     input.press.kind === "done" || →     false ||
it("ZV-PRESS-GAP: A pressed release reads on its way from the press itself until HQ publishes it on its way, and a refused press leaves nothing on its way; breaks: right after Release the sheet turns back to the offer until HQ's standing arrives", () => {
  const base = {
    held: undefined,
    inFlight: undefined,
    stalled: undefined,
    suggestion: "v0.1.2",
    releases: [row("v0.1.0", "live")],
  };
  const sent = releaseFollows({ ...base, made: undefined, press: { kind: "running" } });
  expect([sent.releasing, sent.ticking]).toEqual([true, true]);
  // HQ accepted it and has not yet published it: the press still says it is on its way.
  const accepted = releaseFollows({ ...base, made: "v0.1.1", press: { kind: "done" } });
  expect([accepted.tag, accepted.releasing, accepted.ticking]).toEqual(["v0.1.1", true, true]);
  // HQ's standing arrives: the same release, now rolling by HQ's word.
  const published = releaseFollows({
    ...base,
    made: "v0.1.1",
    press: { kind: "done" },
    inFlight: "v0.1.1",
    releases: [row("v0.1.1", undefined), row("v0.1.0", "live")],
  });
  expect([published.releasing, published.rolling]).toEqual([true, true]);
  const refused = releaseFollows({
    ...base,
    made: undefined,
    press: { kind: "refused", reason: "Production is busy." },
  });
  expect([refused.tag, refused.releasing, refused.ticking]).toEqual(["v0.1.2", false, false]);
});

// witness: packages/client-runtime/src/zerops/releaseRecorded.ts | changed.some((part) => part.repo === repository && part.setup === setups.get(hostname)) → changed.some((part) => part.repo === repository)
it("ZV-BUILT-PARTS: A release names a change by the production runtimes its build changed, matched by repository and setup, never one that only calls a changed part or every runtime its repository builds; with no build recorded it says nothing from the build; breaks: a change to one part of a repository four runtimes build from is tagged with all four", () => {
  const { change } = Schema.decodeUnknownSync(Schema.Struct({ change: HqChange }))(
    recordedValue("GET /api/apps/:appId/changes/:n/metadata 200", "mate-hq/change.merged"),
  );
  const build = change.previewBuild;
  const [changed] = build?.parts ?? [];
  if (build === undefined || changed === undefined)
    throw new Error("the recorded merge has no build parts");
  // Four production runtimes built from the change's one repository; one builds the changed part.
  const repositories = new Map(
    ["app", "api", "worker", "status"].map((hostname) => [hostname, changed.repo] as const),
  );
  const setups = new Map([
    ["app", changed.setup],
    ["api", "api"],
    ["worker", "worker"],
    ["status", "status"],
  ]);
  const caller = { ...changed, part: "apistage", setup: "api", role: "caller" as const };
  const withCaller: Pick<HqChange, "previewBuild"> = {
    previewBuild: { ...build, parts: [changed, caller] },
  };
  expect([
    builtServices(withCaller, { repositories, setups }),
    builtServices({}, { repositories, setups }),
    builtServices(withCaller, { repositories, setups: undefined }),
  ]).toEqual([["app"], undefined, undefined]);
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts | tagged?.standing === "live" || (input.landed === true && tagged?.standing === undefined); → tagged?.standing === "live";
it("ZV-LANDED: A release opened from its door after a reload, whose rollout HQ says went live while production's read of its versions does not name it, reads released, never Releasing… with every step checked; breaks: Releasing… after a reload on a release live for an hour", () => {
  const follows = releaseFollows({
    made: "v0.1.22",
    held: { tag: "v0.1.22" },
    press: { kind: "idle" },
    inFlight: undefined,
    stalled: undefined,
    suggestion: "v0.1.23",
    releases: [row("v0.1.22", undefined), row("v0.1.21", undefined)],
  });
  const outcome = (landed: boolean) =>
    releaseOutcomeOf({
      tagged: follows.tagged,
      releasing: follows.releasing,
      stalled: follows.stalled,
      superseded: follows.superseded,
      reads: { environmentInputs: [], stalled: undefined },
      pressing: false,
      tag: follows.tag,
      clockMs: Date.parse(TAGGED) + 3_600_000,
      rolling: follows.rolling,
      landed,
    }).kind;
  expect({ landed: outcome(true), unsaid: outcome(false) }).toEqual({
    landed: "released",
    unsaid: "releasing",
  });
});
