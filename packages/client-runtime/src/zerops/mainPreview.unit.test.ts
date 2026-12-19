import { HqRun } from "@t3tools/shared/hqChanges";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";

import {
  mainPreviewFailure,
  mainPreviewReport,
  mainPreviewStanding,
  mergedMainStanding,
  mergedMainWords,
} from "./mainPreview.ts";

const run = (slot: HqRun["slot"], part: string, state: HqRun["state"]) => ({ slot, part, state });

const decodeRun = Schema.decodeUnknownSync(HqRun);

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

// witness: packages/client-runtime/src/zerops/mainPreview.ts |   if (mains.some((run) => run.state === "building")) return "updating"; →   if (mains.some((run) => run.commit !== merges.get(run.repo))) return "updating";
it("ZV-MERGEDMAIN: A merged change's card says where its Mate's main preview stands by each run's own state (#1194): Serving the previous version · Updating only while one builds, Main's preview includes #N once every one runs it since its merge (a later main included), the version before open where its own merge failed, Held at the previous version where its stage is held, and Behind main for a commit gap with nothing building, never a build; breaks: a 200 from the previous main reads as a fault, or a gap reads as building", () => {
  const merge = "c".repeat(40);
  const before = "b".repeat(40);
  const after = "d".repeat(40);
  const merges = new Map([["app", merge]]);
  const at = (commit: string | null, state: HqRun["state"], failedCommit?: string): HqRun =>
    decodeRun({
      slot: "main",
      repo: "app",
      part: "appstage",
      host: "appstage",
      commit,
      state,
      ...(failedCommit === undefined ? {} : { failedCommit }),
    });
  const heads = (head: string) => new Map([["app", head]]);
  const held = { follows: false, repos: [{ repo: "app", target: before, behind: true }] };
  const said = (runs: ReadonlyArray<HqRun>, head = merge, stage?: typeof held) => {
    const standing = mergedMainStanding(merges, runs, heads(head), stage);
    return standing === undefined ? undefined : mergedMainWords(standing, 4);
  };
  expect([
    said([at(before, "building")]),
    said([at(merge, "running")]),
    said([at(after, "asleep")], after),
    said([at(before, "failed", merge)]),
    said([at(before, "running")], merge, held),
    said([at(before, "running")]),
    said([]),
  ]).toEqual([
    "Serving the previous version · Updating",
    "Main's preview includes #4",
    "Main's preview includes #4",
    "#4 failed to build · previous version open",
    "Held at the previous version · Updates only manually",
    "Behind main",
    undefined,
  ]);
});
