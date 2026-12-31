import type { HqReleaseStanding } from "@t3tools/shared/hqRelease";
import { expect, it } from "vite-plus/test";

import {
  offersMoreThan,
  releaseMoment,
  releaseRow,
  rollBackTags,
  runsNewerParts,
  rollBackTarget,
  standingWordOf,
  type FlowRelease,
  type ReleaseEntry,
  type ReleaseStandingWord,
  liveVersions,
} from "./release.ts";
import { releaseReview } from "./reviewVerdict.ts";
import { releaseOutcomeOf } from "./releaseFacts.ts";

const API = "1a2b3c4d".repeat(5);
const WEB = "5e6f7a8b".repeat(5);
const OLD = "9c9c9c9c".repeat(5);

const release = (
  tag: string,
  entries: ReadonlyArray<ReleaseEntry>,
  over: Partial<FlowRelease> = {},
): FlowRelease => ({
  effects: [],
  tags: [],
  tag,
  verdict: "approved",
  standing: "live",
  parts: [],
  detail: undefined,
  line: "",
  entries,
  taggedAt: "2026-11-01T08:00:00Z",
  ...over,
});

// witness: packages/client-runtime/src/zerops/release.ts | return word !== undefined && STANDING_WORDS.has(word) → return word !== undefined
it("ZV-STANDING-WORD: A release stands where HQ's word says, and one HQ says nothing of, or says a word this build does not know, is not known; breaks: a release whose end nobody knows reads Live, or its row reads no word at all", () => {
  const said = (word: string): HqReleaseStanding => ({ word, at: null, why: null, parts: [] });
  expect([said("live"), said("was_live"), said("paused"), undefined].map(standingWordOf)).toEqual([
    "live",
    "was_live",
    "not_known",
    "not_known",
  ]);
});

// witness: packages/client-runtime/src/zerops/release.ts | release.verdict === "refused" ? "Refused" : RELEASE_DIDNT_GO_LIVE → "Refused"
it("ZV-RELEASE-ROW-WORD: A release's row says each of HQ's standings in one word, a roll back on its way as a roll back, and a release HQ refused to make apart from one whose deploys it refused; breaks: an approved release HQ could not deploy reads as one somebody refused", () => {
  const word = (standing: ReleaseStandingWord, over: Partial<FlowRelease> = {}) => {
    const failure =
      standing === "failed" || standing === "refused"
        ? {
            word:
              standing === "refused" && over.verdict !== "refused"
                ? ("not_sent" as const)
                : standing,
            at: null,
            why: null,
            parts: [],
            failed: [],
            uncreated: null,
            last: true,
            over: false,
          }
        : null;
    return releaseRow(release("v0.1.1", [], { standing, failure, ...over }), undefined).word;
  };
  expect([
    word("waiting"),
    word("rolling"),
    word("rolling", { rollbackOf: "v0.1.0" }),
    word("live"),
    word("was_live"),
    word("failed"),
    word("refused"),
    word("refused", { verdict: "refused" }),
    word("not_known"),
  ]).toEqual([
    "Releasing",
    "Releasing",
    "Rolling back",
    "Went live",
    "Went live",
    "Deploy failed",
    "Didn't go live",
    "Refused",
    "Deploy status unknown",
  ]);
});

// witness: packages/client-runtime/src/zerops/release.ts |     missed || release.standing === "not_known" ? entriesAt(release, "live") : NO_ENTRIES; →     missed ? entriesAt(release, "live") : NO_ENTRIES;
it("ZV-ROW-RUNNING: A release whose deploy failed, or ended unknown, lists the commits that went live, and a failed one the ones that did not, by HQ's word on each part, and no running ones where none did; breaks: the parts a failed release put live cannot be told from the ones it did not, or History loses the release of a commit beside one whose end is unknown", () => {
  const entries = [
    { service: "api", commit: API },
    { service: "web", commit: WEB },
    { service: "mail", commit: OLD },
  ];
  const row = (
    words: ReadonlyArray<string>,
    failed: readonly string[],
    standing: ReleaseStandingWord = "failed",
  ) =>
    releaseRow(
      release("v0.1.1", entries, {
        standing,
        failure: {
          word: standing === "failed" ? "failed" : "not_known",
          at: null,
          why: null,
          parts: [],
          failed,
          uncreated: null,
          last: true,
          over: false,
        },
        parts: entries.map(({ service }, index) => ({
          service,
          word: words[index]!,
          why: null,
          job: null,
        })),
      }),
      undefined,
    );
  expect(
    [
      row(["live", "live", "failed"], ["mail"]),
      row(["failed", "refused", "failed"], ["api", "web", "mail"]),
      row(["live", "not_known", "not_known"], [], "not_known"),
    ].map(({ running, failedEntries }) => [
      running?.map(({ service }) => service),
      failedEntries.map(({ service }) => service),
    ]),
  ).toEqual([
    [["api", "web"], ["mail"]],
    [undefined, ["api", "web", "mail"]],
    [["api"], []],
  ]);
});

// witness: packages/client-runtime/src/zerops/release.ts | (release.standing === "not_known" && older) → release.standing === "not_known"
it("ZV-ROLLBACK-WAS-LIVE: Roll back is offered to a release that was live and to an older one nobody can tell the end of, where it lists a commit the live one does not, never to one that failed or runs, to a newer one not known, nor to one whose every commit the live one lists; breaks: nobody can go back to an old release whose end HQ never recorded, or Roll back is offered to one that never went live or that a roll back just repeated", () => {
  const was = [
    { service: "api", commit: OLD },
    { service: "web", commit: WEB },
  ];
  const live = release("v0.1.2", [
    { service: "api", commit: API },
    { service: "web", commit: WEB },
  ]);
  const repeated = release("v0.1.3", was, { rollbackOf: "v0.1.1" });
  const offered = (standing: ReleaseStandingWord, over = live, older = true) =>
    releaseRow(release("v0.1.1", was, { standing }), over, { older }).rollBack;
  expect({
    wasLive: offered("was_live"),
    repeated: offered("was_live", repeated),
    failed: offered("failed"),
    refused: offered("refused"),
    unknown: offered("not_known"),
    unknownRepeated: offered("not_known", repeated),
    unknownNewer: offered("not_known", live, false),
    rolling: offered("rolling"),
  }).toEqual({
    wasLive: true,
    repeated: false,
    failed: false,
    refused: false,
    unknown: true,
    unknownRepeated: false,
    unknownNewer: false,
    rolling: false,
  });
});

// witness: packages/client-runtime/src/zerops/release.ts |       (release.standing === "live" && mixed) || →       false ||
it("ZV-ROLLBACK-MIXED: Roll back is offered to the live release while a newer one that ended with only some services live left its commits running, and not while that one is on its way or put nothing new live; breaks: after a release that failed in part nothing brings production back whole to the version that ran before it", () => {
  const live = release("v0.1.1", [
    { service: "api", commit: OLD },
    { service: "web", commit: WEB },
  ]);
  const newer = (standing: ReleaseStandingWord, api: string, commit = API) =>
    release(
      "v0.1.2",
      [
        { service: "api", commit },
        { service: "web", commit: API },
      ],
      {
        standing,
        parts: [
          { service: "api", word: api, why: null, job: null },
          { service: "web", word: "failed", why: null, job: null },
        ],
      },
    );
  const target = (over: FlowRelease) => {
    const releases = [over, live];
    const mixed = runsNewerParts(releases);
    return rollBackTarget(releases.map((each) => releaseRow(each, live, { mixed })));
  };
  expect([
    target(newer("failed", "live")),
    target(newer("not_known", "live")),
    target(newer("rolling", "live")),
    target(newer("failed", "failed")),
    target(newer("failed", "live", OLD)),
  ]).toEqual(["v0.1.1", "v0.1.1", undefined, undefined, undefined]);
});

// witness: packages/client-runtime/src/zerops/release.ts |     ? (release.standingAt ?? release.taggedAt) →     ? release.taggedAt
it("ZV-RELEASE-MOMENT: A release is dated by when it went live, one on its way by when what runs of it began, a Run again included, and one that did not go live by when it was made; breaks: an old release reads live since its tag, or a Run again's clock counts from the first try", () => {
  const taggedAt = "2026-11-01T08:00:00Z";
  const standingAt = "2026-11-03T09:30:00Z";
  const moment = (standing: ReleaseStandingWord, at?: string) =>
    releaseMoment({ standing, standingAt: at, taggedAt });
  expect([
    moment("live", standingAt),
    moment("was_live", standingAt),
    moment("rolling", standingAt),
    moment("live"),
    moment("failed", standingAt),
  ]).toEqual([standingAt, standingAt, standingAt, taggedAt, taggedAt]);
});

// witness: packages/client-runtime/src/zerops/release.ts |     .filter((release) => releaseWentLive(release.standing)) →     .filter((release) => release.standing !== "failed")
it("ZV534: The Board's Live lane offers the version production runs and every one it ran before, newest first, production's marked and each dated by when it went live, leaving out one on its way, refused, failed or not known; breaks: the reader picks a release that never reached production and reads its changes as live", () => {
  const at = "2026-11-01T08:00:00Z";
  const row = (tag: string, standing: ReleaseStandingWord, standingAt?: string) => ({
    tag,
    standing,
    standingAt,
    taggedAt: at,
  });
  const offered = liveVersions(
    [
      row("v0.5.0", "rolling"),
      row("v0.4.3", "refused"),
      row("v0.4.2", "live", "2026-11-01T08:20:00Z"),
      row("v0.4.1", "failed"),
      row("v0.4.0", "was_live"),
      row("v0.3.9", "not_known"),
    ],
    Date.parse(at),
  ).map(({ tag, live, at: went }) => [tag, live, went]);
  expect(offered).toEqual([
    ["v0.4.2", true, "2026-11-01T08:20:00Z"],
    ["v0.4.0", false, at],
  ]);
});

// witness: packages/client-runtime/src/zerops/release.ts | return releases.slice(live).flatMap((release) => (release.rollBack ? [release.tag] : [])); → return releases.flatMap((release) => (release.rollBack ? [release.tag] : []));
it("ZV535: Roll back goes to the newest release older than the one production runs that may be rolled back to, and to none while nothing says which runs; breaks: a newer release, or a refused one, is offered as the way back", () => {
  const row = (tag: string, standing: ReleaseStandingWord, rollBack: boolean) => ({
    tag,
    standing,
    rollBack,
  });
  const cases = [
    [[row("v5", "rolling", false), row("v4", "live", false), row("v3", "was_live", true)], "v3"],
    [[row("v5", "was_live", true), row("v4", "live", false), row("v3", "was_live", true)], "v3"],
    [[row("v4", "live", false), row("v3", "rolling", false), row("v2", "was_live", true)], "v2"],
    [[row("v4", "live", false), row("v3", "failed", false)], undefined],
    [[row("v4", "was_live", true), row("v3", "was_live", true)], undefined],
  ] as const;
  for (const [releases, target] of cases)
    expect([releases.map(({ tag }) => tag), rollBackTarget(releases)]).toEqual([
      releases.map(({ tag }) => tag),
      target,
    ]);
});

// witness: packages/client-runtime/src/zerops/release.ts | return ran ?? tags[0]; → return tags[0];
it("ZV-ROLLBACK-KNOWN-FIRST: Roll back goes to the newest older release known to have been live before a newer one nobody can tell the end of, and to that one where none is known; breaks: one press takes production to a release that may never have run", () => {
  const row = (tag: string, standing: ReleaseStandingWord) => ({
    tag,
    standing,
    rollBack: standing !== "live",
  });
  const live = row("v4", "live");
  const unknown = row("v3", "not_known");
  expect([
    rollBackTarget([live, unknown, row("v2", "was_live"), row("v1", "was_live")]),
    rollBackTarget([live, unknown]),
  ]).toEqual(["v2", "v3"]);
});

// witness: packages/client-runtime/src/zerops/release.ts |   if (live === -1) return []; →   if (live === -1) return releases.map(({ tag }) => tag);
it("ZV537: A Roll back may take production to every release older than the one it runs that may be rolled back to, newest first, and to none while nothing says which runs; breaks: the project's page offers Roll back to a release newer than production's, or before anything says which one runs", () => {
  const row = (tag: string, standing: ReleaseStandingWord, rollBack: boolean) => ({
    tag,
    standing,
    rollBack,
  });
  const cases = [
    [[row("v5", "was_live", true), row("v4", "live", false), row("v3", "was_live", true)], ["v3"]],
    [
      [
        row("v4", "live", false),
        row("v3", "failed", false),
        row("v2", "was_live", true),
        row("v1", "was_live", true),
      ],
      ["v2", "v1"],
    ],
    [[row("v4", "was_live", true), row("v3", "was_live", true)], []],
  ] as const;
  for (const [releases, tags] of cases)
    expect([releases.map(({ tag }) => tag), rollBackTags(releases)]).toEqual([
      releases.map(({ tag }) => tag),
      tags,
    ]);
});

// witness: packages/client-runtime/src/zerops/release.ts |     return was === undefined || !sameCommit(was.commit, commit); →     return was === undefined;
it("ZV-OFFERS-MORE: A stopped release's press reviews the offer only where it carries what the stopped one did not, another commit of a service or another service, and releases it again where it is the same; breaks: a failed v0.1.1 reads Release again while v0.1.2 carries a newer merge, or Review v0.1.2 while nothing new waits", () => {
  const stopped = [
    { service: "api", commit: API },
    { service: "web", commit: WEB },
  ];
  expect({
    same: offersMoreThan(stopped, stopped),
    newerCommit: offersMoreThan(stopped, [{ service: "api", commit: OLD }, stopped[1]!]),
    anotherService: offersMoreThan(stopped, [...stopped, { service: "worker", commit: OLD }]),
    fewer: offersMoreThan(stopped, [stopped[0]!]),
    nothingOffered: offersMoreThan(stopped, []),
  }).toEqual({
    same: false,
    newerCommit: true,
    anotherService: true,
    fewer: false,
    nothingOffered: false,
  });
});

// witness: packages/client-runtime/src/zerops/releaseFacts.ts | { receipt: tagged.receipt } → {}
it("ZV-RELEASE-LEFT: The row and sheet keep the sentence HQ recorded for a hand version", () => {
  const line = "Production left web on the version set by hand.";
  const label = "Went live with exceptions";
  const made = release("v0.1.1", [{ service: "web", commit: WEB }], {
    became: { word: "live", label, line, since: null, seen: null, moving: false, tone: "warning" },
  });
  const row = releaseRow(made, made);
  expect(row).toMatchObject({ word: label, line });
  const outcome = releaseOutcomeOf({
    tagged: row,
    releasing: false,
    pressing: false,
    tag: row.tag,
    clockMs: 0,
  });
  expect(outcome).toMatchObject({ kind: "released", receipt: { label, line } });
  const review = releaseReview({
    outcome,
    tag: row.tag,
    changes: undefined,
    onStage: undefined,
    gate: { allowed: true },
    permission: undefined,
    replaces: { kind: "first" },
    services: ["web"],
    now: 0,
  });
  expect(review.verdict).toMatchObject({ title: label, why: line });
});

// witness: packages/client-runtime/src/zerops/release.ts | release.became?.tone === "warning" → false
it("ZV-LIVE-LEFT: The release Production runs says what runs in place of a service it left; breaks: the row reads as if all of it ran", () => {
  const line = "web was left on the version put there by hand.";
  const made = (tone: "warning" | "success") =>
    release("v0.1.1", [{ service: "web", commit: WEB }], {
      became: { word: "live", label: "Live", line, since: null, seen: null, moving: false, tone },
    });
  const row = (tone: "warning" | "success") =>
    releaseRow(made(tone), made(tone), { current: true });
  expect(row("warning")).toMatchObject({ word: "Live", line: `Production runs v0.1.1. ${line}` });
  expect(row("success").line).toBe("Production runs v0.1.1.");
});

// witness: packages/client-runtime/src/zerops/release.ts | current && → true &&
it("ZV-RECEIPT: A receipt alone says Went live", () => {
  const made = release("v0.1.1", [{ service: "api", commit: API }]);
  const row = releaseRow(made, made);
  expect(row.word).toBe("Went live");
  expect(liveVersions([row], 0)[0]?.live).toBe(false);
  expect(
    rollBackTags([
      row,
      releaseRow(
        release("v0.1.0", [{ service: "api", commit: OLD }], { standing: "was_live" }),
        made,
      ),
    ]),
  ).toEqual(["v0.1.0"]);
});
