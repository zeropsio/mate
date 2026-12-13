import { HqRun } from "@t3tools/shared/hqChanges";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";

import { mateNextRelease, nextReleaseStanding } from "./nextReleaseLinks.ts";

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
    { kind: "first" },
    { kind: "same", live: "v0.1.4" },
    { kind: "ahead", live: "v0.1.4", count: 3 },
    { kind: "ahead", live: "v0.1.4", count: undefined },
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
    );
  expect([ran("main"), ran("dev"), ran("preview")].map(({ runs, sites }) => [runs, sites])).toEqual(
    [
      [true, undefined],
      [false, undefined],
      [false, undefined],
    ],
  );
});
