import { HqRun } from "@t3tools/shared/hqChanges";
import { Schema } from "effect";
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

const decodeRun = Schema.decodeUnknownSync(HqRun);
const mainRun = (part: string, commit: string | null, address?: string) =>
  decodeRun({
    slot: "main",
    repo: "app",
    part,
    host: part,
    commit,
    ...(address === undefined ? {} : { address }),
    state: "running",
  });
const MAIN = "a".repeat(40);
const OLDER = "b".repeat(40);
const heads = new Map([["app", MAIN]]);

// witness: packages/client-runtime/src/zerops/mainPreview.ts |     if (run.slot !== "main") return []; →     if (run.slot !== "main" || run.address === undefined) return [];
it("ZV-SITES: Every main run of a runs report is a main's preview where merged work runs, also one zcp reports without a public address; a dev or a change's preview run is none; breaks: a project whose main's preview runs with no public address reads as having nowhere to try a change and offers Add stage (R3, 2026-12-12)", () => {
  const sites = mainPreviewSites(
    [
      mainRun("zakazkystage", MAIN),
      decodeRun({
        ...run("dev", "webstage", "running"),
        repo: "app",
        host: "webpool-2",
        commit: null,
        address: "https://webpool-7f5-4002.prg1.zerops.app",
      }),
      decodeRun({
        ...run("preview", "webstage", "failed"),
        repo: "app",
        host: "webc4",
        change: 4,
        commit: null,
      }),
    ],
    heads,
  );
  expect(sites).toHaveLength(1);
  expect(sites[0]).toMatchObject({ mark: "running", url: undefined });
});

// witness: packages/client-runtime/src/zerops/mainPreview.ts |     return [{ part: partName(run.part), mark, url: serves ? run.address : undefined }]; →     return [{ part: partName(run.part), mark, url: run.address }];
it("ZV-SITES-MAIN: A main's preview standing in for a project's Stage offers its address only while it runs main's head; one still on an older main reads as building and offers none; breaks: the project page's stage row links an older main's build while the new one builds", () => {
  const address = "https://appstage-1df2-3000.prg1.zerops.app";
  const stands = (commit: string) => {
    const [site] = mainPreviewSites([mainRun("appstage", commit, address)], heads);
    return [site?.mark, site?.url];
  };
  expect([stands(MAIN), stands(OLDER)]).toEqual([
    ["running", address],
    ["busy", undefined],
  ]);
});
