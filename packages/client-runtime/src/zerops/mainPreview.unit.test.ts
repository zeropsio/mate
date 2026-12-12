import type { HqRun } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import { mainPreviewFailure, mainPreviewSites } from "./mainPreview.ts";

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

// witness: packages/client-runtime/src/zerops/mainPreview.ts |     run.slot === "main" ? [{ part: partName(run.part), url: run.address, state: run.state }] →     run.slot === "main" && run.address !== undefined ? [{ part: partName(run.part), url: run.address, state: run.state }]
it("ZV-SITES: Every main run of a runs report is a main's preview where merged work runs, also one zcp reports without a public address; a dev or a change's preview run is none; breaks: a project whose main's preview runs with no public address reads as having nowhere to try a change and offers Add stage (R3, 2026-12-12)", () => {
  const sites = mainPreviewSites([
    { ...run("main", "zakazkystage", "running") },
    { ...run("dev", "webstage", "running"), address: "https://webpool-7f5-4002.prg1.zerops.app" },
    { ...run("preview", "webstage", "failed") },
  ]);
  expect(sites).toHaveLength(1);
  expect(sites[0]).toMatchObject({ state: "running", url: undefined });
});
