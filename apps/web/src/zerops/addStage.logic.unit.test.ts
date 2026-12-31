import { expect, it } from "vite-plus/test";

import {
  stageFileOf,
  stageFilesNow,
  stageMoved,
  stageSheet,
  type StageFile,
  type StageFilesRead,
} from "./addStage.logic";
import { NEW_STAGE_DRAFT, stageStartOf } from "./stage.logic";

const tier = (revision: string, ...hostnames: ReadonlyArray<string>) => ({
  kind: "tier" as const,
  tier: "stage" as const,
  revision,
  yaml: ["services:", ...hostnames.map((name) => `  - hostname: ${name}\n    type: bun@1.4`)].join(
    "\n",
  ),
});
const present = (revision: string, ...hostnames: ReadonlyArray<string>) => ({
  state: "present" as const,
  tier: tier(revision, ...hostnames),
});
const MAIN = { ...NEW_STAGE_DRAFT, name: "Stage" };
const BRANCH = { ...MAIN, source: "branch" as const, branch: "release" };
const answered = { revision: "new", importYaml: tier("new", "app", "search").yaml };

const read = (
  recipe: StageFilesRead["recipe"],
  file: StageFile = { kind: "main" },
): StageFilesRead => ({ recipe, file });
/** The `release` branch's own file as the sheet reads it: its head, then the file at that commit. */
const onBranch = (sha: string, ...hostnames: ReadonlyArray<string>): StageFile =>
  stageFileOf({
    draft: BRANCH,
    asked: "release",
    home: { state: "known", answer: { sha } } as never,
    blob: {
      state: "known",
      answer: { content: tier(sha, ...hostnames).yaml, truncated: false },
    } as never,
  });
/** What the sheet draws and what its press sends, from one state of the reads. */
const shown = (
  files: StageFilesRead,
  moved: Parameters<typeof stageFilesNow>[1],
  draft: typeof MAIN | typeof BRANCH,
) => {
  const now = stageFilesNow(files, moved, draft);
  const { stage, press } = stageSheet({
    project: "Shop",
    recipe: now.recipe.state,
    yaml: now.recipe.tier?.yaml,
    file: now.file,
  });
  return {
    services: stage.creates?.map(({ hostname }) => hostname),
    held: press?.held,
    sends: stageStartOf(draft, now.recipeHead).recipeHead,
  };
};

// witness: apps/web/src/zerops/addStage.logic.ts | (settled && recipeHead !== moved.over) → settled
it("CDS-STAGE-MOVED: A Stage refused because its setup files moved draws the files HQ answered with and its next press sends their commit; breaks: the sheet keeps the old list and every press is refused, or a service nobody was shown is made", () => {
  const old = read(present("old", "app"));
  expect(shown(old, undefined, MAIN)).toEqual({ services: ["app"], held: false, sends: "old" });
  expect(shown(old, stageMoved(answered, MAIN, old), MAIN)).toEqual({
    services: ["app", "search"],
    held: false,
    sends: "new",
  });
});

// witness: apps/web/src/zerops/addStage.logic.ts | file.kind === "branch" ? file.revision : undefined; → recipe.tier?.revision;
it("CDS-STAGE-BRANCH-HEAD: A Stage from a branch sends the commit its branch's file was read at, main's where the setup repository has no such branch, and none while that file is not read; breaks: the first press is refused though nothing changed", () => {
  const main = present("main", "app", "db");
  expect(shown(read(main, onBranch("release", "app")), undefined, BRANCH)).toEqual({
    services: ["app"],
    held: false,
    sends: "release",
  });
  expect(shown(read(main), undefined, BRANCH).sends).toBe("main");
  for (const kind of ["unknown", "absent"] as const)
    expect(shown(read(main, { kind }), undefined, BRANCH).sends).toBeUndefined();
});

// witness: apps/web/src/zerops/addStage.logic.ts | file.kind === "branch" ? stageRecipe(file.revision, file.yaml) : recipe → recipe
it("CDS-STAGE-BRANCH-TIER: A branch with its own Stage setup supplies the tier even when main has none; breaks: Add a Stage stays disabled after the branch is priced", () => {
  const missing = { state: "absent" as const, tier: undefined };
  for (const main of [missing, present("main", "db")]) {
    const files = read(main, onBranch("release", "app"));
    expect(shown(files, undefined, BRANCH)).toEqual({
      services: ["app"],
      held: false,
      sends: "release",
    });
    expect(stageFilesNow(files, undefined, BRANCH).recipe.tier).toEqual(tier("release", "app"));
  }
  expect(shown(read(missing), undefined, BRANCH).held).toBe(true);
});

// witness: apps/web/src/zerops/addStage.logic.ts | (file.why ?? "loading") → (file.why ?? "present")
it("CDS-STAGE-BIRTH-RECIPE: A Stage with its own agent uses the selected branch's setup and revision and waits for that file; breaks: creation imports main's services while the branch is still loading", () => {
  const draft = { ...BRANCH, ownMate: true };
  const main = present("main", "db");
  for (const [file, expected] of [
    [onBranch("release", "app"), present("release", "app")],
    [{ kind: "main" }, main],
    [{ kind: "unknown" }, { state: "loading", tier: undefined }],
    [{ kind: "absent" }, { state: "absent", tier: undefined }],
    [
      { kind: "unknown", why: "unreadable" },
      { state: "unreadable", tier: undefined },
    ],
    [
      { kind: "unknown", why: "too_large" },
      { state: "too_large", tier: undefined },
    ],
  ] as const) {
    const files = stageFilesNow(read(main, file), undefined, draft);
    expect(files.recipe).toEqual(expected);
    expect(files.recipeHead).toBe(expected.tier?.revision);
  }
});

// witness: apps/web/src/zerops/addStage.logic.ts | if (branchProblem(typed) !== undefined) return { kind: "unknown", why: "branch" }; → void 0;
it("CDS-STAGE-BIRTH-ENDS: A Stage with its own agent waits only while the branch's file is read: with no branch Git takes its press is open and says so, and a read that ended without the file says why; breaks: the dialog reads for ever and no press moves it on", () => {
  const draft = { ...BRANCH, ownMate: true };
  const known = { state: "known", answer: { sha: "release" }, busy: false, failed: false };
  const blob = (answer: object) => ({ state: "known", answer, busy: false, failed: false });
  const failed = { state: "failed", words: "" };
  const state = (branch: string, home?: object, read?: object) =>
    stageFilesNow(
      {
        recipe: present("main", "db"),
        file: stageFileOf({
          draft: { ...draft, branch },
          asked: branch,
          home: home as never,
          blob: read as never,
        }),
      },
      undefined,
      { ...draft, branch },
    ).recipe.state;
  expect([
    state(""),
    state("a..b"),
    state("release"),
    state("release", { ...known, busy: true }),
    state("release", failed),
    state("release", { state: "withheld" }),
    state("release", { ...known, answer: { sha: null } }),
    state("release", known),
    state("release", known, failed),
    state("release", known, blob({ content: null, truncated: false })),
    state("release", known, blob({ content: "", truncated: true })),
  ]).toEqual([
    "present",
    "present",
    "loading",
    "loading",
    "unreadable",
    "unreadable",
    "unreadable",
    "loading",
    "unreadable",
    "unreadable",
    "too_large",
  ]);
});

// witness: apps/web/src/zerops/addStage.logic.ts |     : { kind: "branch", revision, yaml }; →     : { kind: "branch", revision: "main", yaml };
it("CDS-STAGE-BRANCH-MOVED: A branch that moved up to main while the sheet was open is asked about again: the press sends the commit shown, and HQ's refusal draws the branch's new files until a newer read of it; breaks: a Stage other than the one priced is made", () => {
  const main = present("main", "app", "search");
  const priced = read(main, onBranch("release", "app"));
  expect(shown(priced, undefined, BRANCH).sends).toBe("release");
  const moved = stageMoved({ ...answered, revision: "main" }, BRANCH, priced);
  const now = { services: ["app", "search"], held: false, sends: "main" };
  expect(shown(priced, moved, BRANCH)).toEqual(now);
  expect(shown(read(main, { kind: "unknown" }), moved, BRANCH)).toEqual(now);
  expect(shown(read(main, onBranch("next", "app", "db")), moved, BRANCH)).toEqual({
    services: ["app", "db"],
    held: false,
    sends: "next",
  });
});

// witness: apps/web/src/zerops/addStage.logic.ts | moved.branch === stageBranch(draft); → true;
it("CDS-STAGE-MOVED-SOURCE: The refusal's files hold only for the source they were read from: on main until its newer files arrive, on a branch for that branch alone, never for a Stage with its own Mate; breaks: a Stage from main is priced and sent with a branch's files", () => {
  const old = read(present("old", "app"));
  const ofMain = stageMoved(answered, MAIN, old);
  const ofBranch = stageMoved(answered, BRANCH, old);
  const sends = (...args: Parameters<typeof stageFilesNow>) => stageFilesNow(...args).recipeHead;
  expect(sends(read({ state: "loading", tier: undefined }), ofMain, MAIN)).toBe("new");
  expect(sends(read(present("newest", "app")), ofMain, MAIN)).toBe("newest");
  expect(sends(old, ofBranch, MAIN)).toBe("old");
  expect(sends(old, ofBranch, { ...BRANCH, branch: "demo" })).toBe("old");
  expect(sends(old, ofBranch, { ...BRANCH, ownMate: true })).toBe("old");
});

// witness: apps/web/src/zerops/addStage.logic.ts | input.recipe === "too_large" → input.recipe === ("large" as never)
it("CDS-STAGE-WHY-UNREAD: Add a Stage says whether the setup files are being read, cannot be read now or are too large, and waits in each; breaks: one sentence stands for all three and a person waits for a read that never ends", () => {
  const holds = (["loading", "unreadable", "too_large"] as const).map((recipe) => {
    const { hold, press } = stageSheet({ project: "Shop", recipe, yaml: undefined });
    return [hold, press?.held];
  });
  expect(holds).toEqual([
    ["Reading how the project runs…", true],
    ["Mate can't read the setup files right now.", true],
    [
      "The project's setup files are too large for Mate to read. Its Mate can make them smaller.",
      true,
    ],
  ]);
});
