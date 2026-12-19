import { HqRun } from "@t3tools/shared/hqChanges";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";

import { mainPreviewFailure, mainPreviewReport, mainPreviewStanding } from "./mainPreview.ts";

const run = (slot: HqRun["slot"], part: string, state: HqRun["state"]) => ({ slot, part, state });

// witness: packages/client-runtime/src/zerops/mainPreview.ts |     if (run.slot === "main" && run.state === "failed") parts.add(partName(run.part)); →     if (run.slot !== "dev" && run.state === "failed") parts.add(partName(run.part));
it("ZV602: A Mate's main's preview stands failed for exactly the parts whose main run its runs report says failed, each by the part's name; a change's own failed preview, and a main's preview building, asleep or unread, name none; breaks: one change's failed check reads on every open change as main not building", () => {
  expect([
    mainPreviewFailure([
      run("main", "apistage", "failed"),
      run("main", "webstage", "running"),
      run("preview", "webstage", "failed"),
      run("main", "dbstage", "building"),
      run("main", "jobstage", "asleep"),
      run("main", "mailstage", "unknown"),
    ]),
    mainPreviewFailure([run("preview", "apistage", "failed"), run("main", "apistage", "running")]),
    mainPreviewFailure(undefined),
  ]).toEqual([{ parts: ["api"] }, undefined, undefined]);
});

const facts = {
  reading: false,
  runs: true,
  behind: false,
  failure: undefined,
  builds: false,
} as const;

// witness: packages/client-runtime/src/zerops/mainPreview.ts |   if (facts.behind) return "behind"; →   if (facts.behind && facts.builds) return "behind";
it("ZV-MAINSTANDING: A Mate's main preview says Behind main whenever HQ holds it behind main, before a failed or building part, so its Update is offered; with nothing merged it says so, and only one that runs main, building nothing, says Up to date; breaks: a held copy reads Up to date and its Update is never offered", () => {
  expect([
    mainPreviewStanding({ ...facts, reading: true }),
    mainPreviewStanding({ ...facts, runs: false }),
    mainPreviewStanding({ ...facts, behind: true }),
    mainPreviewStanding({ ...facts, behind: true, failure: { parts: ["api"] }, builds: true }),
    mainPreviewStanding({ ...facts, failure: { parts: ["api"] }, builds: true }),
    mainPreviewStanding({ ...facts, builds: true }),
    mainPreviewStanding(facts),
  ]).toEqual(["reading", "none", "behind", "behind", "failed", "building", "current"]);
});

const decodeRun = Schema.decodeUnknownSync(HqRun);

// witness: packages/client-runtime/src/zerops/mainPreview.ts |     runs: runs?.some(({ slot }) => slot === "main") === true, →     runs: runs?.some(({ slot, address }) => slot === "main" && address !== undefined) === true,
it("ZV-SITES: Every main run of a Mate's runs report is its main preview running, also one zcp reports without a public address, which offers no tile; a dev or a change's preview run is none; breaks: a Mate whose main preview runs with no public address says nothing merged yet (R3, 2026-12-12)", () => {
  const ran = (slot: "main" | "dev" | "preview") =>
    mainPreviewReport(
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
