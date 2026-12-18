import { HqRun } from "@t3tools/shared/hqChanges";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";

import { mateNextRelease, nextReleaseStanding, releasePartly } from "./nextReleaseLinks.ts";

/** No release whose creation failed. */
const NONE: ReadonlySet<string> = new Set();

const work = (live: string | null, carries: ReadonlyArray<string> | null) => ({
  live: live === null ? null : { tag: live, at: "2026-12-13T12:21:00Z" },
  release: { carries },
});

// witness: packages/client-runtime/src/zerops/nextReleaseLinks.ts |   if (carries !== null && carries.length === 0) return { kind: "same", ...live }; →   if (carries === null || carries.length === 0) return { kind: "same", ...live };
it("ZV-NEXTSTANDING: The next release is not live yet while nothing went live, the same as live where nothing merged since the live version, and that many merged since it as HQ's Work counts what it carries, uncounted where HQ does not say; breaks: the Mate's link calls work the users do not have the same as live, or names a release where none went live", () => {
  expect([
    nextReleaseStanding(work(null, ["c:3"])),
    nextReleaseStanding(work("v0.1.4", [])),
    nextReleaseStanding(work("v0.1.4", ["c:3", "c:5", "c:6"])),
    nextReleaseStanding(work("v0.1.4", null)),
    nextReleaseStanding(undefined),
  ]).toEqual([
    { kind: "first", count: 1 },
    { kind: "same", live: "v0.1.4" },
    { kind: "ahead", live: "v0.1.4", count: 3 },
    { kind: "ahead", live: "v0.1.4", count: undefined },
    undefined,
  ]);
});

const sha = (letter: string) => letter.repeat(40);

/** A release row: its commit per part, the parts whose deploy failed and the ones production runs. */
const row = (
  tag: string,
  commits: Readonly<Record<string, string>>,
  over: {
    readonly standing?: "live" | "deploy-failed";
    readonly verdict?: "approved" | "refused";
    readonly failed?: ReadonlyArray<string>;
    readonly running?: ReadonlyArray<string>;
  } = {},
) => {
  const entries = Object.entries(commits).map(([service, letter]) => ({
    service,
    commit: sha(letter),
  }));
  const of = (services: ReadonlyArray<string> | undefined) =>
    entries.filter(({ service }) => services?.includes(service) === true);
  return {
    tag,
    verdict: over.verdict ?? "approved",
    standing: over.standing,
    entries,
    failedEntries: of(over.failed),
    ...(over.running === undefined ? {} : { running: of(over.running) }),
  };
};

// witness: packages/client-runtime/src/zerops/nextReleaseLinks.ts |     return before !== undefined && !sameCommit(before, commit); →     return !sameCommit(before, commit);
it("ZV-RELEASE-PARTLY: A failed release that runs on some of the parts it moved went out partly, counted over those parts against what the release before ran, past a newer one HQ refused or one that failed on every part it moved; a part it left as it was never counts, so one that failed on the only part it moved, or a first release, went out on none; breaks: a release that went out to three of four parts reads as if it never happened, or one that failed on the one part it moved reads 1 of 2 parts instead of what merged since the release before", () => {
  const v0 = row("v0.1.0", { app: "a", api: "b", worker: "c", mail: "d" }, { standing: "live" });
  // v0.1.1 moved all four; mail failed, the others run it.
  const v1 = row(
    "v0.1.1",
    { app: "e", api: "f", worker: "1", mail: "2" },
    { standing: "deploy-failed", failed: ["mail"], running: ["app", "api", "worker"] },
  );
  // v0.1.1 moved only api, which failed: web runs the commit v0.1.0 ran.
  const onlyApi = row(
    "v0.1.1",
    { app: "a", api: "f", worker: "c", mail: "d" },
    { standing: "deploy-failed", failed: ["api"], running: ["app", "worker", "mail"] },
  );
  const v2 = (over: Parameters<typeof row>[2]) =>
    row("v0.1.2", { app: "3", api: "4", worker: "5", mail: "6" }, over);
  const failedWhole = v2({ standing: "deploy-failed", failed: ["app", "api", "worker", "mail"] });
  const partly = { tag: "v0.1.1", live: 3, of: 4 };
  expect([
    releasePartly([v1, v0], NONE),
    releasePartly([onlyApi, v0], NONE),
    releasePartly([v2({ standing: "live" }), v1, v0], NONE),
    releasePartly([v2({}), v1, v0], NONE),
    releasePartly([v2({ verdict: "refused" }), v1, v0], NONE),
    releasePartly([failedWhole, v1, v0], NONE),
    // A first release after Put it live: production already ran main, the release moved nothing.
    releasePartly(
      [
        row(
          "v0.1.0",
          { app: "a", mail: "d" },
          { standing: "deploy-failed", failed: ["mail"], running: ["app"] },
        ),
      ],
      NONE,
    ),
    // A second partial release moved worker and mail, mail against v0.1.0, the last that ran it.
    releasePartly(
      [
        row(
          "v0.1.2",
          { app: "e", api: "f", worker: "8", mail: "7" },
          { standing: "deploy-failed", failed: ["worker"], running: ["app", "api", "mail"] },
        ),
        v1,
        v0,
      ],
      NONE,
    ),
    releasePartly([], NONE),
  ]).toEqual([
    partly,
    undefined,
    undefined,
    undefined,
    partly,
    partly,
    undefined,
    { tag: "v0.1.2", live: 1, of: 2 },
    undefined,
  ]);
  const said = releasePartly([v1, v0], NONE);
  expect([
    nextReleaseStanding(work("v0.1.0", ["c:12", "c:13", "c:14"]), said),
    nextReleaseStanding(work(null, ["c:12"]), said),
    nextReleaseStanding(work("v0.1.1", []), undefined),
  ]).toEqual([
    { kind: "ahead", live: "v0.1.0", count: 3, partly },
    { kind: "first", count: 1, partly },
    { kind: "same", live: "v0.1.1" },
  ]);
});

// witness: packages/client-runtime/src/zerops/nextReleaseLinks.ts |     if (release.failedEntries.some((entry) => entry.service === service)) return true; →     if (release.failedEntries.some((entry) => entry.service === service)) return false;
it("ZV-RELEASE-PARTLY-NEW: A part a release adds and whose first deploy failed is one it moved, as HQ ran its deploy, so a release that ran on its other moved parts went out partly; breaks: a release whose only failure is a new part's first deploy reads N merged since the release before, as if it never ran", () => {
  const v0 = row("v0.1.0", { api: "a", web: "c" }, { standing: "live" });
  const v1 = row(
    "v0.1.1",
    { api: "b", web: "c", worker: "d" },
    { standing: "deploy-failed", failed: ["worker"], running: ["api", "web"] },
  );
  expect(releasePartly([v1, v0], NONE)).toEqual({ tag: "v0.1.1", live: 1, of: 2 });
});

// witness: packages/client-runtime/src/zerops/nextReleaseLinks.ts |   release.verdict === "refused" || (notCreated.has(release.tag) && release.standing !== "live"); →   release.verdict === "refused";
it("ZV-RELEASE-PARTLY-UNCREATED: A release whose creation of services failed deployed nothing: it is no part's earlier commit and is passed over, as a refused one is, unless production runs it; breaks: a release after one that could not be created reads as gone out on none, or one that could not be created hides the partial release before it", () => {
  const v0 = row("v0.1.0", { api: "a", web: "c" }, { standing: "live" });
  const uncreated = row("v0.1.1", { api: "b", web: "c", db: "1" });
  // v0.1.2 lists api's v0.1.1 commit again, which deploys, and moves web, which fails.
  const v2 = row(
    "v0.1.2",
    { api: "b", web: "e", db: "1" },
    { standing: "deploy-failed", failed: ["web", "db"], running: ["api"] },
  );
  const partial = row(
    "v0.1.1",
    { api: "b", web: "e" },
    { standing: "deploy-failed", failed: ["web"], running: ["api"] },
  );
  const addsDb = row("v0.1.2", { api: "b", web: "e", db: "1" });
  expect([
    releasePartly([v2, uncreated, v0], new Set(["v0.1.1"])),
    releasePartly([addsDb, partial, v0], new Set(["v0.1.2"])),
    releasePartly([addsDb, partial, v0], new Set()),
    releasePartly([{ ...addsDb, standing: "live" }, partial, v0], new Set(["v0.1.2"])),
  ]).toEqual([
    { tag: "v0.1.2", live: 1, of: 3 },
    { tag: "v0.1.1", live: 1, of: 2 },
    undefined,
    undefined,
  ]);
});

const decodeRun = Schema.decodeUnknownSync(HqRun);

// witness: packages/client-runtime/src/zerops/nextReleaseLinks.ts |     runs: runs?.some(({ slot }) => slot === "main") === true, →     runs: runs?.some(({ slot, address }) => slot === "main" && address !== undefined) === true,
it("ZV-SITES: Every main run of a Mate's runs report is a main's preview the next release runs on, also one zcp reports without a public address, which offers no tile; a dev or a change's preview run is none; breaks: a project whose main's preview runs with no public address reads as having nowhere to try a change and offers Add stage (R3, 2026-12-12)", () => {
  const ran = (slot: "main" | "dev" | "preview") =>
    mateNextRelease(
      [
        decodeRun({
          slot,
          repo: "app",
          part: "zakazkystage",
          host: "zakazkystage",
          commit: null,
          state: "running",
          ...(slot === "preview" ? { change: 4 } : {}),
        }),
      ],
      new Map(),
      { groupId: "shop", mateProjectId: "lark" },
      new Set(),
    );
  expect([ran("main"), ran("dev"), ran("preview")].map(({ runs, sites }) => [runs, sites])).toEqual(
    [
      [true, undefined],
      [false, undefined],
      [false, undefined],
    ],
  );
});
