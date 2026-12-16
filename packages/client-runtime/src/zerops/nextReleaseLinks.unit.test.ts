import { HqRun } from "@t3tools/shared/hqChanges";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";

import { mateNextRelease, nextReleaseStanding, releasePartly } from "./nextReleaseLinks.ts";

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

// witness: packages/client-runtime/src/zerops/nextReleaseLinks.ts |       verdict !== "refused" && (standing !== "deploy-failed" || partly !== undefined), →       verdict !== "refused",
it("ZV-RELEASE-PARTLY: The newest release production was moved to that went out partly is named with its parts beside HQ's count of what waits, past a newer one HQ refused or one that failed on every part; a newest that went live whole or is on its way names none; breaks: a release that went out to three of four parts reads as if it never happened, Next release · 3 merged since the release before it", () => {
  const partial = {
    tag: "v0.1.1",
    verdict: "approved",
    standing: "deploy-failed",
    partly: { live: 3, of: 4 },
  } as const;
  const v2 = { tag: "v0.1.2", verdict: "approved", partly: undefined } as const;
  const live = { ...v2, standing: "live" } as const;
  const onItsWay = { ...v2, standing: undefined } as const;
  const refused = { ...onItsWay, verdict: "refused" } as const;
  const failedWhole = { ...v2, standing: "deploy-failed" } as const;
  expect([
    releasePartly([partial, live]),
    releasePartly([live, partial]),
    releasePartly([onItsWay, partial]),
    releasePartly([refused, partial]),
    releasePartly([failedWhole, partial]),
    releasePartly([failedWhole]),
    releasePartly([]),
  ]).toEqual([
    { tag: "v0.1.1", live: 3, of: 4 },
    undefined,
    undefined,
    { tag: "v0.1.1", live: 3, of: 4 },
    { tag: "v0.1.1", live: 3, of: 4 },
    undefined,
    undefined,
  ]);
  const partly = releasePartly([partial]);
  expect([
    nextReleaseStanding(work("v0.1.0", ["c:12", "c:13", "c:14"]), partly),
    nextReleaseStanding(work(null, ["c:12"]), partly),
    nextReleaseStanding(work("v0.1.1", []), undefined),
  ]).toEqual([
    { kind: "ahead", live: "v0.1.0", count: 3, partly: { tag: "v0.1.1", live: 3, of: 4 } },
    { kind: "first", count: 1, partly: { tag: "v0.1.1", live: 3, of: 4 } },
    { kind: "same", live: "v0.1.1" },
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
    );
  expect([ran("main"), ran("dev"), ran("preview")].map(({ runs, sites }) => [runs, sites])).toEqual(
    [
      [true, undefined],
      [false, undefined],
      [false, undefined],
    ],
  );
});
