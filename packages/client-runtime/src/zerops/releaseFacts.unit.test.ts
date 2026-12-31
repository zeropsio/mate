import type { HqReleaseFailure, Release, HqReleaseStanding } from "@t3tools/shared/hqRelease";
import { expect, it } from "vite-plus/test";

import {
  flowReleaseOf,
  lastReleaseFailure,
  liveRelease,
  releaseRow,
  type FlowReleaseRow,
} from "./release.ts";
import {
  releaseFacts,
  releaseFailure,
  releaseFollows,
  releaseOutcomeOf,
  releaseNotCreatedWords,
  releaseStarted,
} from "./releaseFacts.ts";
import { rollbackFromHistories } from "./releaseRecorded.ts";

const TAGGED = "2026-11-01T08:00:00Z";

/** HQ's answer of how a release did not go live (`release.StandsOf`), with nothing else said. */
const answered = (
  word: HqReleaseFailure["word"],
  over: Partial<HqReleaseFailure> = {},
): HqReleaseFailure => ({
  word,
  at: null,
  why: null,
  parts: [],
  failed: [],
  uncreated: null,
  over: false,
  last: false,
  ...over,
});

const FAILURE_WORDS: Partial<Record<FlowReleaseRow["standing"], HqReleaseFailure["word"]>> = {
  failed: "failed",
  refused: "not_sent",
  not_known: "not_known",
};

const row = (
  tag: string,
  standing: FlowReleaseRow["standing"],
  verdict: FlowReleaseRow["verdict"] = "approved",
  failure: Partial<HqReleaseFailure> = {},
): FlowReleaseRow => ({
  ...(verdict === "refused"
    ? { failure: answered("refused", failure) }
    : FAILURE_WORDS[standing] === undefined
      ? {}
      : { failure: answered(FAILURE_WORDS[standing], failure) }),
  ...(standing === "waiting" || standing === "rolling" ? { onItsWay: { since: TAGGED } } : {}),
  effects: [],
  tags: [],
  tag,
  verdict,
  detail: undefined,
  line: "",
  entries: [{ service: "api", commit: "a".repeat(40) }],
  taggedAt: TAGGED,
  standing,
  parts: [],
  word: "",
  rollBack: false,
  failedEntries: [],
});

const outcomeOf = (
  follows: ReturnType<typeof releaseFollows>,
  clockMs: number = Date.parse(TAGGED),
) =>
  releaseOutcomeOf({
    tagged: follows.tagged,
    releasing: follows.releasing,
    stalled: follows.stalled,
    superseded: follows.superseded,
    pressing: false,
    tag: follows.tag,
    clockMs,
  });

// witness: packages/client-runtime/src/zerops/releaseFacts.ts | ? input.releases.slice(0, at).find((entry) => entry.verdict !== "refused") → ? input.releases.slice(0, at)[0]
it("ZV148: A release HQ can't tell the end of reads unknown with its clock stopped, and a followed release that was live ends when a newer, unrefused one sits above it, while one still on its way is followed on; breaks: a release that still deploys reads stopped once a newer one was made", () => {
  const stalled = releaseFollows({
    made: "v0.1.1",
    held: undefined,
    press: { kind: "done" },
    inFlight: undefined,
    suggestion: "v0.1.2",
    releases: [row("v0.1.1", "not_known"), row("v0.1.0", "live")],
  });
  expect(stalled.ticking).toBe(false);
  expect(outcomeOf(stalled)).toEqual({ kind: "stalled", at: TAGGED, unknown: true });

  const follow = (
    newer: FlowReleaseRow,
    standing: FlowReleaseRow["standing"],
    inFlight: string | undefined,
  ) =>
    releaseFollows({
      made: "v0.1.1",
      held: undefined,
      press: { kind: "done" },
      inFlight,
      suggestion: "v0.1.3",
      releases: [newer, row("v0.1.1", standing), row("v0.1.0", "was_live")],
    });
  const superseded = follow(row("v0.1.2", "live"), "was_live", undefined);
  expect(superseded.superseded).toEqual({ by: "v0.1.2", live: "v0.1.2" });
  expect(superseded.ticking).toBe(false);
  expect(outcomeOf(superseded)).toEqual({ kind: "superseded", by: "v0.1.2", live: "v0.1.2" });

  expect(follow(row("v0.1.2", "refused", "refused"), "was_live", undefined).superseded).toBe(
    undefined,
  );
  const going = follow(row("v0.1.2", "rolling"), "rolling", "v0.1.2");
  expect([outcomeOf(going).kind, going.ticking]).toEqual(["releasing", true]);
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts | tagged?.standing === "was_live" → tagged !== undefined
it("ZV-END-BEFORE-NEWER: A release HQ refused, or can't tell the end of, says so in its sheet also once a newer one is live, as its row does; breaks: the row reads Deploy status unknown and its sheet Production runs v0.1.2", () => {
  const sheet = (standing: FlowReleaseRow["standing"]) =>
    outcomeOf(
      releaseFollows({
        made: undefined,
        held: { tag: "v0.1.1" },
        press: { kind: "idle" },
        inFlight: undefined,
        suggestion: "v0.1.3",
        releases: [row("v0.1.2", "live"), row("v0.1.1", standing, "approved", { why: "quota" })],
      }),
    );
  expect([sheet("refused"), sheet("not_known")]).toEqual([
    { kind: "stalled", at: TAGGED, error: "quota" },
    { kind: "stalled", at: TAGGED, unknown: true, error: "quota" },
  ]);
});

/** A release as HQ sends it, moving `api` to another setup at the commit it already runs. */
const sent = (standing: HqReleaseStanding, answer: Partial<Release> = {}): Release => ({
  tag: "v0.1.1",
  sha: "f".repeat(40),
  entries: [{ service: "api", sha: "a".repeat(40) }],
  by: "u1",
  at: TAGGED,
  state: "approved",
  reason: null,
  rollbackOf: null,
  effects: [],
  tags: [],
  standing,
  ...answer,
});

// witness: packages/client-runtime/src/zerops/release.ts | const standing = standingWordOf(release.standing); → const standing = "live";
it("ZV-ONE-END: A release that lists only commits production already runs reads on its way in the list and in its sheet while HQ deploys it, and failed with its service and HQ's reason once its deploy fails, while the earlier one stays live; breaks: the list reads Live over a release that still deploys or failed", () => {
  const earlier = row("v0.1.0", "live");
  const read = (standing: HqReleaseStanding, answer: Partial<Release>) => {
    const made = flowReleaseOf(sent(standing, answer));
    const releases = [releaseRow(made, earlier), earlier];
    const outcome = outcomeOf(
      releaseFollows({
        made: undefined,
        held: { tag: "v0.1.1" },
        press: { kind: "idle" },
        inFlight: undefined,
        suggestion: "v0.1.2",
        releases,
      }),
    );
    const last = lastReleaseFailure(releases);
    const failure = last === undefined ? undefined : releaseFailure(last);
    return {
      list: releases[0]!.word,
      sheet: outcome.kind,
      failed: failure && [failure.services, failure.error],
      runs: liveRelease(releases)?.tag,
    };
  };
  const api = { service: "api", job: "41", why: null };
  expect([
    read(
      { word: "rolling", at: TAGGED, why: null, parts: [{ ...api, word: "rolling" }] },
      { onItsWay: { since: TAGGED } },
    ),
    read(
      {
        word: "failed",
        at: "2026-11-01T08:03:00Z",
        why: null,
        parts: [{ ...api, word: "failed" }],
      },
      {
        failure: answered("failed", {
          at: "2026-11-01T08:03:00Z",
          why: "npm ci exited 1",
          parts: [{ service: "api", why: "npm ci exited 1" }],
          failed: ["api"],
          last: true,
        }),
      },
    ),
  ]).toEqual([
    { list: "Releasing", sheet: "releasing", failed: undefined, runs: "v0.1.0" },
    {
      list: "Deploy failed",
      sheet: "failed",
      failed: [["api"], "npm ci exited 1"],
      runs: "v0.1.0",
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts |     onItsWay === tag || →     onItsWay === input.made ||
it("ZV-ONITSWAY: A release on its way that this review did not press, opened from production's line, a reload or another window, is followed on its way by its tag, even while the version offered next still names that tag; breaks: See progress on a first release shows its start form and judges its version against itself", () => {
  const follows = releaseFollows({
    made: undefined,
    held: undefined,
    press: { kind: "idle" },
    inFlight: "v0.1.0",
    suggestion: "v0.1.0",
    releases: [row("v0.1.0", "rolling")],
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
    suggestion: "v0.1.1",
    releases: [row("v0.1.0", "failed")],
  });
  expect({ tag: follows.tag, releasing: follows.releasing }).toEqual({
    tag: "v0.1.1",
    releasing: false,
  });
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts | ? reasons.map(({ service, reason }) => `${service}: ${reason}`).join("; ") → ? reasons.map(({ reason }) => reason).join("; ")
it("ZV584: A release whose deploys failed says each failed service's reason as HQ recorded it, and when it ended; breaks: Production says the release didn't go live with no Zerops error", () => {
  const entries = [
    { service: "api", commit: "b".repeat(40) },
    { service: "web", commit: "b".repeat(40) },
  ];
  const failure = releaseFailure(
    row("v1.0.7", "failed", "approved", {
      at: "2026-12-09T10:05:00Z",
      why: "build: npm ci exited 1",
      parts: [
        { service: "api", why: "build: npm ci exited 1" },
        { service: "web", why: "deploy: port 3000 closed" },
      ],
      failed: entries.map(({ service }) => service),
    }),
  );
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

// witness: packages/client-runtime/src/zerops/releaseRecorded.ts | if (liveAt === targetAt) return { leaving: UNRECORDED, comingBack: UNRECORDED }; → if (liveAt === targetAt) return { leaving: { state: "known", changes: [] }, comingBack: UNRECORDED };
it("ZV-BACK-TO-LIVE: A roll back to the live release, offered while a newer one's parts run, does not say from the histories what leaves; breaks: its sheet says nothing leaves production", () => {
  const releases = [
    { tag: "v0.1.2", state: "approved", rollbackOf: null },
    { tag: "v0.1.1", state: "approved", rollbackOf: null },
  ] as const;
  expect(rollbackFromHistories({ releases, live: "v0.1.1", target: "v0.1.1" })).toEqual({
    leaving: { state: "unrecorded" },
    comingBack: { state: "unrecorded" },
  });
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

// witness: packages/client-runtime/src/zerops/releaseFacts.ts |   const live = input.releases.find(recordedLive)?.tag; →   const live = input.releases[0]?.tag;
it("ZV-FROM-LIVE: A release replaces the release that stands live, the one every surface names as what production runs, even where an older release was the last to land by a rollout of its own; breaks: the sheet reads v1.0.8 -> v1.0.9 while the pill and Production say v1.0.7 runs", () => {
  const facts = releaseFacts({
    tag: "v1.0.9",
    releases: [
      row("v1.0.8", "failed"),
      row("v1.0.7", "live"),
      row("v1.0.6", "was_live"),
      row("v1.0.5", "was_live"),
    ],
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
    releases: [row("v0.1.1", "rolling"), row("v0.1.0", "live")],
  });
  expect([published.releasing, published.ticking]).toEqual([true, true]);
  const refused = releaseFollows({
    ...base,
    made: undefined,
    press: { kind: "refused", reason: "Production is busy." },
  });
  expect([refused.tag, refused.releasing, refused.ticking]).toEqual(["v0.1.2", false, false]);
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts | if (state === "unresolved") → if (state === "failed")
it("ZV-CREATION-UNANSWERED: An unanswered creation stays unknown", () => {
  const creation = { reason: null, state: "unresolved", services: ["cache"] } as const;
  expect(releaseNotCreatedWords(creation)).toContain("Mate can't tell whether cache was created");
  expect(releaseNotCreatedWords({ ...creation, services: ["cache", "db"] })).toContain(
    "cache and db",
  );
});
