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
  mainPreviewCodeWithoutPart,
  mainPreviewUnrun,
} from "./mainPreview.ts";
import { MAIN_BRANCH_WORDS, mainBranchesOf } from "./repoState.ts";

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
  told: true,
  stopped: false,
} as const;

// witness: packages/client-runtime/src/zerops/mainPreview.ts |   if (facts.stopped) return "stopped"; →   if (facts.stopped && facts.builds) return "stopped";
it("ZV-MAINSTOPPED: A stopped Mate's main preview says its Mate is stopped, ahead of Behind main, a failure and Up to date, whatever its last runs report said; with nothing merged it still says so; breaks: a stopped Mate's merged app reads Up to date and offers tiles to pages nothing serves", () => {
  const stopped = { ...facts, stopped: true };
  expect([
    mainPreviewStanding(stopped),
    mainPreviewStanding({ ...stopped, behind: true }),
    mainPreviewStanding({ ...stopped, failure: { parts: ["api"] } }),
    mainPreviewStanding({ ...stopped, runs: false }),
  ]).toEqual(["stopped", "stopped", "stopped", "none"]);
});

// witness: packages/client-runtime/src/zerops/mainPreview.ts |   if (facts.behind) return "behind"; →   if (facts.behind && facts.builds) return "behind";
it("ZV-MAINSTANDING: A Mate's main preview says Behind main whenever HQ holds it behind main, before a failed or building part, so its Update is offered; with nothing merged it says so, and only one that runs main, building nothing, says Up to date, never one nobody can tell runs; breaks: a held copy reads Up to date and its Update is never offered", () => {
  expect([
    mainPreviewStanding({ ...facts, reading: true }),
    mainPreviewStanding({ ...facts, runs: false }),
    mainPreviewStanding({ ...facts, behind: true }),
    mainPreviewStanding({ ...facts, behind: true, failure: { parts: ["api"] }, builds: true }),
    mainPreviewStanding({ ...facts, failure: { parts: ["api"] }, builds: true }),
    mainPreviewStanding({ ...facts, builds: true, told: false }),
    mainPreviewStanding({ ...facts, told: false }),
    mainPreviewStanding(facts),
  ]).toEqual(["reading", "none", "behind", "behind", "failed", "building", "unknown", "current"]);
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
it("ZV-MERGEDMAIN: A merged change stands on its Mate's main preview by each run's own state (#1194): updating only while one builds, included once every one runs it since its merge (a later main included), failed where its own merge failed, held where its stage is held, and behind for a commit gap with nothing building, never a build; breaks: a 200 from the previous main reads as a fault, or a gap reads as building", () => {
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
    return mergedMainStanding(merges, runs, lines(head), stage);
  };
  expect([
    said([at(before, "building")]),
    said([at(merge, "running")]),
    said([at(after, "asleep")], after),
    said([at(before, "failed", merge)]),
    said([at(before, "running")], merge, held),
    said([at(before, "running")]),
    said([]),
  ]).toEqual(["updating", "includes", "includes", "failed", "held", "behind", undefined]);
});

// witness: packages/shared/src/hqChanges.ts |   if (at !== -1 && (from === -1 ? at === main.length - 1 : at >= from)) return true; →   if (at !== -1 && at === main.length - 1) return true;
it("ZV-MERGEDLATER: A merged change's main preview includes it once it runs any merge recorded after the change's, main's head or not; one running a merge recorded before it stands behind it, and one running a commit no recorded merge names, with main moved past the change, stands nowhere; breaks: a main preview deployed between two later merges reads as not running it and the browser opened on the change never moves to it", () => {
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
  const said = (commit: string) =>
    mergedMainStanding(new Map([["app", merge]]), [at(commit)], lines);
  expect([said(later), said(head), said(earlier), said(unnamed)]).toEqual([
    "includes",
    "includes",
    "behind",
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

// witness: packages/client-runtime/src/zerops/mainPreview.ts | code, in ${mate}'s workspace.` → code, in ${mate}'s project.`
it("ZV-MAINIS: A Mate's main preview says what it runs and where, the app's merged code in the Mate's workspace, and never how it stands, which its badge says (#1214); breaks: the line claims every merged change next to N changes behind", () => {
  expect(MAIN_PREVIEW_WORDS.is("Kit")).toBe("Your app's merged code, in Kit's workspace.");
});

// witness: packages/client-runtime/src/zerops/repoState.ts | mirror == null ? [] : [{ repo: name, branch: main.branch }] → mirror == null ? [] : [{ repo: name, branch: "main" }]
it("ZV-FOLLOWS: Connecting GitHub names the default branch Mate's main follows for each repository HQ mirrors, as HQ names it, and says a push there counts as a merge; a repository kept on no GitHub names none and says the rule alone; breaks: a repository whose default branch is press reads as following a main GitHub never had", () => {
  const follows = mainBranchesOf([
    { name: "app", mirror: {}, main: { branch: "press" } },
    { name: "docs", mirror: null, main: { branch: "main" } },
    { name: "web", main: { branch: "main" } },
  ]);
  expect([
    follows,
    MAIN_BRANCH_WORDS.follows(follows),
    MAIN_BRANCH_WORDS.follows(
      mainBranchesOf([
        { name: "web", mirror: {}, main: { branch: "main" } },
        { name: "api", mirror: {}, main: { branch: "master" } },
      ]),
    ),
    MAIN_BRANCH_WORDS.follows(mainBranchesOf(undefined)),
  ]).toEqual([
    [{ repo: "app", branch: "press" }],
    "Mate follows GitHub's default branch: press. Merges go there; a push there counts as a merge.",
    "Mate follows each repository's default branch on GitHub: api's master and web's main. Merges go there; a push there counts as a merge.",
    "Mate follows GitHub's default branch: merges go there, and a push there counts as a merge.",
  ]);
});

// witness: packages/client-runtime/src/zerops/mainPreview.ts |       (mirror != null || follows !== undefined || mainMergesOf(changes, name).length > 0), →       mirror != null,
it("ZV-NO-PART: A Mate's merged app with nothing running says main has code and the Draft that adds its setup starts it, where a project repository's main is kept on GitHub, follows one, or holds a merged change; a repository HQ made with only its first commit, or the setup repository, says nothing is merged yet; breaks: a repository with merges reads as having nothing merged", () => {
  const kept = { syncedAt: null, divergedSince: null };
  const merged = [
    { number: 3, mergedAt: "2026-12-20T10:00:00Z", repos: [{ repo: "app", mergedSha: "b1" }] },
  ];
  expect([
    mainPreviewCodeWithoutPart(
      [{ name: "app", role: "project", mirror: kept, mainHead: "4d803114" }],
      [],
    ),
    mainPreviewCodeWithoutPart(
      [{ name: "app", role: "project", follows: "https://github.com/a/b", mainHead: "4d" }],
      [],
    ),
    mainPreviewCodeWithoutPart(
      [{ name: "app", role: "project", mirror: null, mainHead: "b1" }],
      merged,
    ),
    mainPreviewCodeWithoutPart(
      [{ name: "app", role: "project", mirror: null, mainHead: "a00f198f" }],
      [],
    ),
    mainPreviewCodeWithoutPart(
      [{ name: "zerops", role: "setup", mirror: kept, mainHead: "g1" }],
      merged,
    ),
    mainPreviewCodeWithoutPart(
      [{ name: "app", role: "project", mirror: kept, mainHead: null }],
      merged,
    ),
    mainPreviewCodeWithoutPart(undefined, undefined),
    MAIN_PREVIEW_WORDS.noPart,
  ]).toEqual([
    true,
    true,
    true,
    false,
    false,
    false,
    false,
    "Main has code, with nothing set up to run it yet: the Draft that adds the setup starts it once it merges.",
  ]);
});

// witness: packages/client-runtime/src/zerops/mainPreview.ts |   if (tier === undefined) return "notYet"; →   if (tier === undefined) return "noPart";
it("ZV-UNRUN: A Mate's merged app with nothing running over main's code says a setup is missing only where main's Mate tier is known to name no part to run; where the tier names one, or is not read, it says only that the Mate doesn't run it yet; breaks: an automated Mate's settings ask for a setup Draft in an app whose setup is merged and released", () => {
  const repos = [{ name: "app", role: "project", mirror: null, mainHead: "b1" }];
  const merged = [
    { number: 3, mergedAt: "2026-12-20T10:00:00Z", repos: [{ repo: "app", mergedSha: "b1" }] },
  ];
  const present = (importYaml: string) =>
    ({ state: "present", importYaml, mainHead: "b1" }) as const;
  expect([
    mainPreviewUnrun(repos, merged, { state: "absent" }),
    mainPreviewUnrun(
      repos,
      merged,
      present("services:\n  - hostname: db\n    type: postgresql@16\n"),
    ),
    mainPreviewUnrun(
      repos,
      merged,
      present("services:\n  - hostname: appstage\n    type: nodejs@22\n    zeropsSetup: prod\n"),
    ),
    mainPreviewUnrun(repos, merged, undefined),
    mainPreviewUnrun(repos, [], { state: "absent" }),
    MAIN_PREVIEW_WORDS.notYet("Otto"),
  ]).toEqual([
    "noPart",
    "noPart",
    "notYet",
    "notYet",
    undefined,
    "Main has code, and Otto doesn't run it yet.",
  ]);
});

// witness: packages/client-runtime/src/zerops/mainPreview.ts | if (facts.services === "needs") return "needs"; → if (facts.services === "needs" && !facts.behind) return "needs";
it("ZV-NEEDS: A stopped Mate says so before its service ask, which holds even an empty merged app until creation gives way to a build", () => {
  const needs = { ...facts, services: "needs" } as const;
  const creating = { ...facts, services: "creating" } as const;
  expect(
    [
      needs,
      { ...needs, behind: true },
      { ...needs, runs: false },
      { ...needs, stopped: true },
      { ...needs, builds: true },
      creating,
      { ...creating, builds: true, behind: true },
    ].map(mainPreviewStanding),
  ).toEqual(["needs", "needs", "needs", "stopped", "needs", "creating", "building"]);
});

// witness: packages/client-runtime/src/zerops/mainPreview.ts | if (services === "needs") return "held"; → if (services === "creating") return "held";
it("ZV-SERVICEHOLD: A service ask holds a merge missing from the running copy even if a part reports a build", () => {
  const before = "a".repeat(40);
  const merge = "b".repeat(40);
  const at = (commit: string, state: string) =>
    decodeRun({ slot: "main", repo: "app", part: "appstage", host: "appstage", commit, state });
  const said = (runs: HqRun[]) =>
    mergedMainStanding(
      new Map([["app", merge]]),
      runs,
      new Map([["app", [before, merge]]]),
      undefined,
      "needs",
    );
  expect([
    said([at(before, "building")]),
    said([at(before, "running")]),
    said([at(merge, "running")]),
    said([]),
  ]).toEqual(["held", "held", "includes", "held"]);
});
