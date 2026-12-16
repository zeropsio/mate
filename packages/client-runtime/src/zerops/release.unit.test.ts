import { expect, it } from "vite-plus/test";

import type { ReleaseDeployFailure } from "./groupDeploys.ts";
import {
  findingsOfHeads,
  rollBackTags,
  rollBackTarget,
  type FlowRelease,
  type ReleaseEntry,
  liveVersions,
  releaseRow,
  releaseRunBy,
} from "./release.ts";

const API = "1a2b3c4d".repeat(5);
const WEB = "5e6f7a8b".repeat(5);
const OLD = "9c9c9c9c".repeat(5);

const release = (tag: string, entries: ReadonlyArray<ReleaseEntry>): FlowRelease => ({
  tag,
  verdict: "approved",
  detail: undefined,
  line: "",
  entries,
  taggedAt: "2026-11-01T08:00:00Z",
});

// witness: packages/client-runtime/src/zerops/release.ts | release.entries.length > 0 && → release.entries.length >= 0 &&
it("ZV145: A release row compares full commits, never short ones, names every failed service, and never calls an empty release Live", () => {
  const full = release("v0.1.1", [
    { service: "api", commit: API },
    { service: "web", commit: WEB },
  ]);
  const empty = release("v0.1.2", []);
  const running = new Map([
    ["api", API],
    ["web", WEB],
  ]);
  expect(releaseRunBy([empty, full], running)).toBe("v0.1.1");
  expect(releaseRunBy([empty], running)).toBeUndefined();

  const short = release("v0.1.3", [
    { service: "api", commit: API.slice(0, 7) },
    { service: "web", commit: WEB.slice(0, 7) },
  ]);
  expect(releaseRunBy([short], running)).toBeUndefined();

  const failed: ReadonlyArray<ReleaseDeployFailure> = [
    { tag: "v0.1.1", service: "web", sha: WEB },
    { tag: "v0.1.1", service: "api", sha: API },
  ];
  const row = releaseRow(full, 0, {
    production: new Map([
      ["api", OLD],
      ["web", OLD],
    ]),
    failed,
    live: false,
  });
  expect(row.standing).toBe("deploy-failed");
  expect(row.failedEntries).toEqual(full.entries);
});

// witness: packages/client-runtime/src/zerops/release.ts |   return ran.slice(Math.max(0, live)).map((release) => { →   return ran.map((release) => {
it("ZV534: The Board's Live lane offers the version production runs and every release before it, newest first, production's marked, leaving out a release newer than production's, one HQ refused and one whose deploy failed; where nothing says which runs, every release that ran is offered; breaks: the reader picks a release that never reached production and reads its changes as live", () => {
  const at = "2026-11-01T08:00:00Z";
  const releases = [
    { tag: "v0.5.0", verdict: "approved", standing: undefined, taggedAt: at },
    { tag: "v0.4.3", verdict: "refused", standing: undefined, taggedAt: at },
    { tag: "v0.4.2", verdict: "approved", standing: "live", taggedAt: at },
    { tag: "v0.4.1", verdict: "approved", standing: "deploy-failed", taggedAt: at },
    { tag: "v0.4.0", verdict: "approved", standing: undefined, taggedAt: at },
    { tag: "v0.3.9", verdict: "approved", standing: undefined, taggedAt: at },
  ] as const;
  const offered = (rows: Parameters<typeof liveVersions>[0]) =>
    liveVersions(rows, Date.parse(at)).map(({ tag, live }) => [tag, live]);
  expect({
    known: offered(releases),
    unknown: offered(
      releases.map((release) => ({
        ...release,
        standing: release.standing === "live" ? undefined : release.standing,
      })),
    ),
  }).toEqual({
    known: [
      ["v0.4.2", true],
      ["v0.4.0", false],
      ["v0.3.9", false],
    ],
    unknown: [
      ["v0.5.0", false],
      ["v0.4.2", false],
      ["v0.4.0", false],
      ["v0.3.9", false],
    ],
  });
});

// witness: packages/client-runtime/src/zerops/release.ts | return releases.slice(live + 1).flatMap((release) => (release.rollBack ? [release.tag] : [])); → return releases.flatMap((release) => (release.rollBack ? [release.tag] : []));
it("ZV535: Roll back goes to the newest release older than the one production runs that may be rolled back to, and to none while nothing says which runs; breaks: a newer release, or a refused one, is offered as the way back", () => {
  const row = (tag: string, standing: "live" | "deploy-failed" | undefined, rollBack: boolean) => ({
    tag,
    standing,
    rollBack,
  });
  const cases = [
    [[row("v5", undefined, false), row("v4", "live", false), row("v3", undefined, true)], "v3"],
    [[row("v5", undefined, true), row("v4", "live", false), row("v3", undefined, true)], "v3"],
    [[row("v4", "live", false), row("v3", undefined, false), row("v2", undefined, true)], "v2"],
    [[row("v4", "live", false), row("v3", "deploy-failed", false)], undefined],
    [[row("v4", undefined, true), row("v3", undefined, true)], undefined],
  ] as const;
  for (const [releases, target] of cases)
    expect([releases.map(({ tag }) => tag), rollBackTarget(releases)]).toEqual([
      releases.map(({ tag }) => tag),
      target,
    ]);
});

// witness: packages/client-runtime/src/zerops/release.ts |   if (live === -1) return []; →   if (live === -1) return releases.map(({ tag }) => tag);
it("ZV537: A Roll back may take production to every release older than the one it runs that may be rolled back to, newest first, and to none while nothing says which runs; breaks: the project's page offers Roll back to a release newer than production's, or before anything says which one runs", () => {
  const row = (tag: string, standing: "live" | "deploy-failed" | undefined, rollBack: boolean) => ({
    tag,
    standing,
    rollBack,
  });
  const cases = [
    [[row("v5", undefined, true), row("v4", "live", false), row("v3", undefined, true)], ["v3"]],
    [
      [
        row("v4", "live", false),
        row("v3", "deploy-failed", false),
        row("v2", undefined, true),
        row("v1", undefined, true),
      ],
      ["v2", "v1"],
    ],
    [[row("v4", undefined, true), row("v3", undefined, true)], []],
  ] as const;
  for (const [releases, tags] of cases)
    expect([releases.map(({ tag }) => tag), rollBackTags(releases)]).toEqual([
      releases.map(({ tag }) => tag),
      tags,
    ]);
});

const finding = (repo: string | undefined, head: string | undefined) => ({
  code: "release_refused",
  where: {
    appId: "app",
    ...(repo === undefined ? {} : { repo }),
    ...(head === undefined ? {} : { head }),
  },
});

// witness: packages/client-runtime/src/zerops/release.ts |     return main == null || sameCommit(head, main); →     return true;
it("ZV-FINDING-HEAD: A finding HQ recorded for a repository at a head is left out of the release once that repository's main is another commit, and one naming no head, or a main not read, stands; breaks: the release sheet shows a refusal HQ gave an older head of main as the current release's", () => {
  const group = finding("group", OLD);
  const api = finding("api", API);
  const noHead = finding("group", undefined);
  const unread = finding("web", OLD);
  const repos = [
    { name: "group", mainHead: WEB },
    { name: "api", mainHead: API },
    { name: "web", mainHead: null },
  ];
  expect(findingsOfHeads([group, api, noHead, unread], repos)).toEqual([api, noHead, unread]);
  expect(findingsOfHeads([group], undefined)).toEqual([group]);
});
