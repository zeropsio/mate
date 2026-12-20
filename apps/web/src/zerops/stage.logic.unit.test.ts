import { expect, it } from "vite-plus/test";

import { HqStage } from "@t3tools/shared/hqStage";
import * as Schema from "effect/Schema";

import {
  branchProblem,
  NEW_STAGE_DRAFT,
  stageDraftProblem,
  stageRowOf,
  stageRuleChoices,
  stageDraftWords,
  newStageName,
  stageRemovalSaid,
  stageSaid,
  stageStartOf,
  stageDeploysOf,
} from "./stage.logic";

const demo: HqStage = {
  source: { kind: "branch", branch: "release" },
  follow: {
    afterMerge: "manual",
    may: ["set"],
  },
  selection: [
    {
      repo: "almanac",
      sha: "4f2a91c",
      cause: "update",
      by: "user-cleo",
      at: "2026-12-16T10:00:00.000Z",
      sourceSha: "9b13e07",
      behind: true,
    },
  ],
  may: ["update"],
};

// witness: apps/web/src/zerops/stage.logic.ts |     update: behind && stage.may.includes("update"), →     update: behind,
it("CDS-STAGE-ROW: A Stage's row says its source and rule, and offers Update only where it is behind and HQ lets the reader update it; breaks: a reader HQ refuses gets an Update button that 403s", () => {
  const refused = { ...demo, may: [] };
  const onHead = {
    ...demo,
    selection: demo.selection.map((entry) => ({ ...entry, behind: false })),
  };
  expect([
    stageRowOf(demo),
    stageRowOf(refused)?.update,
    stageRowOf(onHead)?.update,
    stageRowOf(undefined),
  ]).toEqual([
    { source: "release", rule: "manually", behind: true, update: true },
    false,
    false,
    undefined,
  ]);
});

// witness: apps/web/src/zerops/stage.logic.ts |   return setting.choices.filter(isStageRule); →   return setting.choices as ReadonlyArray<StageRule>;
it("CDS-STAGE-RULES: A Stage's form draws only the rules HQ offers that this build knows, so On a new tag stays hidden until HQ lists it and the build learns it; breaks: a value the web cannot word becomes a radio", () => {
  expect([
    stageRuleChoices({ choices: ["every-push", "build-once", "manual"] }),
    stageRuleChoices({ choices: ["manual"] }),
    stageRuleChoices(undefined),
  ]).toEqual([["every-push", "manual"], ["manual"], ["every-push", "manual"]]);
});

// witness: apps/web/src/zerops/stage.logic.ts |     name.includes("..") || →     false ||
it("CDS-STAGE-BRANCH: A branch name is refused where Git would refuse it, and main points back to the main choice; breaks: HQ answers bad_branch only after the press", () => {
  expect(
    ["release", "feature/a-1", "", "main", "a..b", "-x", "a b", "x.lock", "a/.b"].map(
      branchProblem,
    ),
  ).toEqual([
    undefined,
    undefined,
    "Name the branch.",
    "That is main: choose main above.",
    "Git does not take this as a branch name.",
    "Git does not take this as a branch name.",
    "Git does not take this as a branch name.",
    "Git does not take this as a branch name.",
    "Git does not take this as a branch name.",
  ]);
});

// witness: apps/web/src/zerops/stage.logic.ts |   if (taken.some((other) => stageSlug(other) === slug)) return `This project already has ${name}.`; →   if (false) return `This project already has ${name}.`;
it("CDS-STAGE-DRAFT: A new Stage needs a name no environment of the project holds, whatever its case, and a branch Git takes; breaks: a second Stage named like the first is refused by HQ as environment_name_taken", () => {
  const taken = ["Production", "QA"];
  expect([
    stageDraftProblem(NEW_STAGE_DRAFT, taken),
    stageDraftProblem({ ...NEW_STAGE_DRAFT, name: " qa " }, taken),
    stageDraftProblem({ ...NEW_STAGE_DRAFT, name: "Demo", source: "branch", branch: "" }, taken),
    stageDraftProblem({ ...NEW_STAGE_DRAFT, name: "Demo" }, taken),
    stageDraftProblem({ ...NEW_STAGE_DRAFT, name: "2024" }, taken),
  ]).toEqual([
    "Name the Stage.",
    "This project already has qa.",
    "Name the branch.",
    undefined,
    "Start the name with a letter.",
  ]);
});

// witness: apps/web/src/zerops/stage.logic.ts |     ...(source.kind === "branch" ? { source: { branch: source.branch } } : {}), →     ...{},
it("CDS-STAGE-START: Adding a Stage sends HQ its name as HQ's slug, its branch only when it builds from one, and its rule; breaks: a Stage from release is made following main", () => {
  expect([
    stageStartOf({
      name: " Demo ",
      source: "branch",
      branch: " release ",
      rule: "manual",
      ownMate: false,
    }),
    stageStartOf({ ...NEW_STAGE_DRAFT, name: "Client demo #2!" }),
  ]).toEqual([
    { environment: { name: "demo" }, source: { branch: "release" }, afterMerge: "manual" },
    { environment: { name: "client-demo-2" }, afterMerge: "every-push" },
  ]);
});

// witness: packages/shared/src/hqStage.ts |   afterMerge: Schema.String, →   afterMerge: HqFollowSetting,
it("CDS-STAGE-WIRE: A Stage reads as HQ's navigation sends it, its After merge a bare value and a commit's time unknown, so its row and settings draw; breaks: the place page loses every Stage", () => {
  const sent = {
    source: { kind: "main" },
    follow: { afterMerge: "every-push", may: ["set"] },
    selection: [
      {
        repo: "web",
        sha: "cccc",
        cause: "migrated",
        by: null,
        at: null,
        sourceSha: "dddd",
        behind: true,
      },
    ],
    may: ["update"],
  };
  expect(Schema.is(HqStage)(sent)).toBe(true);
  expect(stageRowOf(sent as HqStage)).toEqual({
    source: "main",
    rule: "every push",
    behind: true,
    update: true,
  });
});

// witness: apps/web/src/zerops/stage.logic.ts |   if (stages === 0 && !slugs.has(stageSlug(first))) return first; →   if (stages === 0 && !slugs.has(stageSlug(first))) return `${first} 1`;
it("CDS-STAGE-NAMED: a new Stage starts with a real name, Stage for the first and Stage 2 for a second, never one the project holds; breaks: the first Stage is sent as Stage 1", () => {
  expect(newStageName([], 0)).toBe("Stage");
  expect(newStageName(["production", "stage"], 1)).toBe("Stage 2");
  expect(newStageName(["production", "Stage 2"], 1)).toBe("Stage 3");
});

// witness: apps/web/src/zerops/stage.logic.ts |   return `${sourceNameOf(draftSource(draft))} · ${stageRuleWord(draft.rule)}`; →   return `main · ${stageRuleWord(draft.rule)}`;
it("CDS-STAGE-CARRIED: Set up the Stage yourself says the sheet's source and rule as its row will, so the form asks for neither again; breaks: a Stage typed from release is shown as main in the form it opens", () => {
  expect(stageDraftWords(NEW_STAGE_DRAFT)).toBe("main · every push");
  expect(
    stageDraftWords({
      name: "Demo",
      source: "branch",
      branch: " release ",
      rule: "manual",
      ownMate: false,
    }),
  ).toBe("release · manually");
});

// witness: apps/web/src/zerops/stage.logic.ts |   const goes = whole → const goes = !whole
it("CDS-STAGE-REMOVAL: a Stage's removal says in its row and its delete dialog what goes with it, its project with its services and data only where HQ created it, and what stays; breaks: an adopted Stage's dialog says its project goes", () => {
  expect(stageRemovalSaid({ name: "Demo", project: "almanac-demo", deleteProject: true })).toEqual({
    line: "Its Zerops project, services and data go with it",
    open: "Remove Demo…",
    going: "Removing Demo…",
    name: "Demo",
    asksName: true,
    words: {
      title: "Remove Demo?",
      body: "Its Zerops project almanac-demo goes from Zerops with its services and data. This can't be undone. Production, main and every change stay as they are.",
      submit: "Remove Demo",
      pending: "Removing…",
    },
  });
  expect(
    stageRemovalSaid({ name: "Demo", project: undefined, deleteProject: false }).words.body,
  ).toBe(
    "Its Zerops project stays in Zerops as it is; Mate stops deploying to it. Production, main and every change stay as they are.",
  );
});

// witness: apps/web/src/zerops/stage.logic.ts |   const whole = stage.deleteProject || stage.mate !== undefined; →   const whole = stage.deleteProject;
it("CDS-STAGE-REMOVAL-OWN-MATE: a Stage holding its own Mate has the same delete dialog, which says that Mate goes with it and asks the Stage's name; breaks: an adopted Stage's own Mate goes untold and unasked", () => {
  const said = stageRemovalSaid({
    name: "Stage 2",
    project: "txt-stage-2",
    deleteProject: false,
    mate: "Rhea",
  });
  expect(said.words.title).toBe("Remove Stage 2?");
  expect(said.words.body).toBe(
    "Stage 2 holds its own Mate Rhea, which goes with it: its conversations and anything it hasn't pushed. Its Zerops project txt-stage-2 goes from Zerops with its services and data. This can't be undone. Production, main and every change stay as they are.",
  );
  expect(said.asksName).toBe(true);
  expect(said.name).toBe("Stage 2");
});

// witness: apps/web/src/zerops/stage.logic.ts |     asksName: whole, →     asksName: true,
it("CDS-STAGE-REMOVAL-TYPED: a Stage's delete dialog asks its name typed only where its project and data go, as a project's delete asks it; breaks: an adopted Stage, whose project stays, asks its name", () => {
  expect(stageRemovalSaid({ name: "Demo", project: undefined, deleteProject: true }).asksName).toBe(
    true,
  );
  expect(
    stageRemovalSaid({ name: "Demo", project: undefined, deleteProject: false }).asksName,
  ).toBe(false);
});

// witness: apps/web/src/zerops/stage.logic.ts | return { title, it: title === "Stage" ? "the Stage" : title }; → return { title: name, it: name };
it("CDS-STAGE-REMOVAL-NAME: a Stage's removal names it as its page does, never by HQ's lowercase environment name; breaks: it reads 'Removes stage from this project.'", () => {
  expect(
    stageRemovalSaid({ name: "stage", project: undefined, deleteProject: true }),
  ).toMatchObject({
    open: "Remove Stage…",
    name: "Stage",
    going: "Removing the Stage…",
  });
  expect(stageSaid("demo")).toEqual({ title: "Demo", it: "Demo" });
});

// witness: apps/web/src/zerops/stage.logic.ts |   if (stage === undefined || stage.source.kind === "main") return undefined; →   if (stage === undefined) return undefined;
it("CDS-STAGE-DEPLOYS: a Stage that builds a branch lists in Deploys what it runs from that branch, its commit, what put it there, who and when, and only a Stage that builds main lists main's merged changes; breaks: a branch Stage's Deploys lists main's merged changes", () => {
  const selected = {
    repo: "app",
    sha: "0123456789abcdef0123456789abcdef01234567",
    cause: "push",
    by: null,
    at: "2026-12-19T22:00:00Z",
    sourceSha: "0123456789abcdef0123456789abcdef01234567",
    behind: false,
  };
  const branch = {
    source: { kind: "branch" as const, branch: "release" },
    follow: { afterMerge: "every-push", may: [] },
    selection: [selected],
    may: [],
  };
  const nameOf = (by: string) => (by === "u-ada" ? "Ada" : undefined);
  expect(stageDeploysOf(branch, nameOf)).toEqual([
    {
      key: "app",
      title: "0123456",
      line: "Pushed to release · automatically",
      at: "2026-12-19T22:00:00Z",
    },
  ]);
  expect(
    stageDeploysOf(
      { ...branch, selection: [{ ...selected, cause: "update", by: "u-ada", behind: true }] },
      nameOf,
    )?.[0]?.line,
  ).toBe("Update pressed · by Ada · behind release");
  expect(stageDeploysOf({ ...branch, source: { kind: "main" } }, nameOf)).toBeUndefined();
});
