import { HqRun, mainLineOf } from "@t3tools/shared/hqChanges";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";

import {
  MAIN_PREVIEW_WORDS,
  mainPreviewBehindBy,
  mainPreviewFailure,
  mainPreviewReport,
  mainPreviewStanding,
  mergedMainStanding,
  mergedMainWords,
} from "./mainPreview.ts";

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

// witness: packages/client-runtime/src/zerops/mainPreview.ts |   if (mains.some((run) => run.state === "building")) return "updating"; →   if (mains.some((run) => run.commit !== merges.get(run.repo))) return "updating";
it("ZV-MERGEDMAIN: A merged change's card says where its Mate's main preview stands by each run's own state (#1194): Serving the previous version · Updating only while one builds, Main's preview includes #N once every one runs it since its merge (a later main included), the version before open where its own merge failed, not yet on main's preview where its stage is held, and that main's preview doesn't run #N yet for a commit gap with nothing building (the change's own fact, never the preview tile's Behind main), never a build; breaks: a 200 from the previous main reads as a fault, or a gap reads as building", () => {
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
  const lines = (head: string) => new Map([["app", mainLineOf([merge], head)]]);
  const held = { follows: false, repos: [{ repo: "app", target: before, behind: true }] };
  const said = (runs: ReadonlyArray<HqRun>, head = merge, stage?: typeof held) => {
    const standing = mergedMainStanding(merges, runs, lines(head), stage);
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
    "Main's preview doesn't include #4 yet",
    "Main's preview doesn't run #4 yet",
    undefined,
  ]);
});

// witness: packages/shared/src/hqChanges.ts |   if (at !== -1 && (from === -1 ? at === main.length - 1 : at >= from)) return true; →   if (at !== -1 && at === main.length - 1) return true;
it("ZV-MERGEDLATER: A merged change's main preview includes it once it runs any merge recorded after the change's, main's head or not; one running a merge recorded before it says it doesn't run the change yet (the change's own fact, never the preview's Behind main), and one running a commit no recorded merge names, with main moved past the change, says nothing; breaks: a main preview deployed between two later merges reads as not running it and the browser opened on the change never moves to it, or a just-merged change's card says Behind main", () => {
  const [earlier, merge, later, head, unnamed] = ["a", "b", "c", "d", "e"].map((c) =>
    c.repeat(40),
  ) as [string, string, string, string, string];
  const at = (commit: string): HqRun =>
    decodeRun({
      slot: "main",
      repo: "app",
      part: "appstage",
      host: "appstage",
      commit,
      state: "running",
    });
  const lines = new Map([["app", mainLineOf([earlier, merge, later], head)]]);
  const said = (commit: string) => {
    const standing = mergedMainStanding(new Map([["app", merge]]), [at(commit)], lines);
    return standing === undefined ? undefined : mergedMainWords(standing, 52);
  };
  expect([said(later), said(head), said(earlier), said(unnamed)]).toEqual([
    "Main's preview includes #52",
    "Main's preview includes #52",
    "Main's preview doesn't run #52 yet",
    undefined,
  ]);
});

// witness: packages/client-runtime/src/zerops/mainPreview.ts |     for (const { number } of merges.slice(served + 1)) lacking.add(number); →     for (const { number } of merges) lacking.add(number);
it("ZV-MAINBEHINDBY: A held main preview counts the changes merged after the one whose merge its main run serves, across the repositories HQ holds behind, each change once; a run naming no commit or a commit that is no change's merge gives no count; breaks: Behind main · N counts changes the preview already runs", () => {
  const merged = (number: number, at: string, ...repos: Array<[string, string]>) => ({
    number,
    mergedAt: at,
    repos: repos.map(([repo, mergedSha]) => ({ repo, mergedSha })),
  });
  const changes = [
    merged(6, "2026-12-19T19:26:40Z", ["app", "a6"]),
    merged(7, "2026-12-19T19:31:45Z", ["app", "a7"]),
    merged(8, "2026-12-19T19:40:00Z", ["app", "a8"], ["api", "p8"]),
    merged(5, "2026-12-19T18:00:00Z", ["api", "p5"]),
    { number: 9, mergedAt: null, repos: [{ repo: "app", mergedSha: null }] },
  ];
  const main = (repo: string, commit: string | null) => ({ slot: "main" as const, repo, commit });
  expect([
    mainPreviewBehindBy(["app"], [main("app", "a6")], changes),
    mainPreviewBehindBy(["app", "api"], [main("app", "a6"), main("api", "p5")], changes),
    mainPreviewBehindBy(["app"], [main("app", "a8")], changes),
    mainPreviewBehindBy(["app"], [main("app", null)], changes),
    mainPreviewBehindBy(["app"], [main("app", "born")], changes),
    mainPreviewBehindBy([], [main("app", "a6")], changes),
  ]).toEqual([2, 2, undefined, undefined, undefined, undefined]);
});

// witness: packages/client-runtime/src/zerops/mainPreview.ts |     standing === "behind" →     standing === "none"
it("ZV-MAINIS: A Mate's main preview says it runs everything merged so far only where it is not held behind main; held behind it says it is held at an earlier main, beside its Behind main badge (#1214); breaks: the line claims everything merged next to Behind main · N changes since", () => {
  expect(
    (["current", "building", "failed", "behind"] as const).map((standing) =>
      MAIN_PREVIEW_WORDS.is("Kit", standing),
    ),
  ).toEqual([
    "Kit's copy of the app, with everything merged so far.",
    "Kit's copy of the app, with everything merged so far.",
    "Kit's copy of the app, with everything merged so far.",
    "Kit's copy of the app, held at an earlier main.",
  ]);
});
