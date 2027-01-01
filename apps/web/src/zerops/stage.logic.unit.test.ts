import { expect, it } from "vite-plus/test";

import { HqStage } from "@t3tools/shared/hqStage";
import type { HqJob } from "@t3tools/client-runtime/zerops/hq";
import * as Schema from "effect/Schema";

import {
  branchProblem,
  isRemovableStage,
  NEW_STAGE_DRAFT,
  stageDraftProblem,
  stageDraftSaid,
  stageRowOf,
  stageRuleChoices,
  newStageName,
  stageRemovalSaid,
  stageSaid,
  stageStartOf,
  stageDeploysOf,
  stageRemovalStands,
  stageTroubleSaid,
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

// witness: apps/web/src/zerops/stage.logic.ts | held === undefined && stage.may.includes("update"), → held === undefined,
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
    {
      source: "release",
      rule: "manually",
      behind: true,
      update: true,
      chosenAt: "2026-12-16T10:00:00.000Z",
    },
    false,
    false,
    undefined,
  ]);
});

// witness: apps/web/src/zerops/stage.logic.ts | behind && held === undefined && → behind &&
it("CDS-STAGEHELD: A Stage whose Update a half merged change holds says so before the press and offers no Update; breaks: Update is pressed only to be refused", () => {
  const held = stageRowOf({ ...demo, held: { change: 41 } });
  expect([held?.update, held?.held]).toEqual([
    false,
    {
      change: 41,
      words: "Change #41 is only partly merged. Merge the rest, then update.",
    },
  ]);
  expect(stageRowOf({ ...demo, held: null })).toEqual(stageRowOf(demo));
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
it("CDS-STAGE-BRANCH: A branch name is refused where Git would refuse it, and main points back to the merged code's choice; breaks: HQ answers bad_branch only after the press", () => {
  expect(
    ["release", "feature/a-1", "", "main", "a..b", "-x", "a b", "x.lock", "a/.b"].map(
      branchProblem,
    ),
  ).toEqual([
    undefined,
    undefined,
    "Name the branch.",
    "That is the merged code: choose it above.",
    "Git does not take this as a branch name.",
    "Git does not take this as a branch name.",
    "Git does not take this as a branch name.",
    "Git does not take this as a branch name.",
    "Git does not take this as a branch name.",
  ]);
});

// witness: apps/web/src/zerops/stage.logic.ts |   return slug.length > 0 && taken.some((other) => stageSlug(other) === slug); →   return false;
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

// witness: apps/web/src/zerops/stage.logic.ts |   if (press.sent) return →   if (false) return
it("CDS-STAGE-SENT: A Stage sent to be created is not refused for its own name; breaks: the sheet says in red that the project already has Stage while that very Stage is being added", () => {
  const draft = { ...NEW_STAGE_DRAFT, name: "Stage" };
  const taken = ["Production", "Stage"];
  expect([
    stageDraftSaid(draft, taken, { tried: true, sent: true }),
    stageDraftSaid(draft, taken, { tried: false, sent: false }),
    stageDraftSaid(NEW_STAGE_DRAFT, taken, { tried: false, sent: false }),
  ]).toEqual([
    { problem: undefined, nameTaken: false },
    { problem: "This project already has Stage.", nameTaken: true },
    { problem: undefined, nameTaken: false },
  ]);
});

// witness: apps/web/src/zerops/stage.logic.ts |       source: source.kind === "branch" ? { branch: source.branch } : {}, →       source: {},
it("CDS-STAGE-START: Adding a Stage sends HQ its name as HQ's slug, its source ({} for main, else its branch) and its rule, all inside environment where HQ reads them; breaks: a Stage from release, or one built only manually, is made from main on every push", () => {
  expect([
    stageStartOf(
      {
        name: " Demo ",
        source: "branch",
        branch: " release ",
        rule: "manual",
        ownMate: false,
      },
      "branch",
    ),
    stageStartOf({ ...NEW_STAGE_DRAFT, name: "Client demo #2!" }, "main"),
  ]).toEqual([
    {
      recipeHead: "branch",
      environment: { name: "demo", source: { branch: "release" }, afterMerge: "manual" },
    },
    {
      recipeHead: "main",
      environment: { name: "client-demo-2", source: {}, afterMerge: "every-push" },
    },
  ]);
});

// witness: packages/shared/src/hqStage.ts |   afterMerge: Schema.String, →   afterMerge: Schema.Struct({ value: Schema.String }),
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

// witness: apps/web/src/zerops/stage.logic.ts | `${project} stays in Zerops as it is; → `${project} goes from Zerops as it is;
it("CDS-STAGE-REMOVAL: a Stage's removal says in its row and its delete dialog what goes with it, its project with its services and data only where HQ created it, and what stays; breaks: an adopted Stage's dialog says its project goes", () => {
  expect(stageRemovalSaid({ name: "Demo", project: "almanac-demo", deleteProject: true })).toEqual({
    line: "Its services and their data go with it",
    going: "Being removed",
    name: "Demo",
    words: {
      title: "Remove Demo?",
      body: "Its Zerops project almanac-demo goes from Zerops with its services and data. This can't be undone. Production, the merged code and every change stay as they are.",
      submit: "Remove Demo",
      pending: "Removing…",
    },
  });
  expect(
    stageRemovalSaid({ name: "Demo", project: undefined, deleteProject: false }).words.body,
  ).toBe(
    "Its Zerops project stays in Zerops as it is; Mate stops deploying to it. Production, the merged code and every change stay as they are.",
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
    "Stage 2 holds its own Mate Rhea, which goes with it: its conversations and anything it hasn't pushed. Its Zerops project txt-stage-2 goes from Zerops with its services and data. This can't be undone. Production, the merged code and every change stay as they are.",
  );
  expect(said.name).toBe("Stage 2");
});

// witness: apps/web/src/zerops/stage.logic.ts | return { title, it: title === "Stage" ? "the Stage" : title }; → return { title: name, it: name };
it("CDS-STAGE-REMOVAL-NAME: a Stage's removal names it as its page does, never by HQ's lowercase environment name; breaks: it reads 'Removes stage from this project.'", () => {
  expect(
    stageRemovalSaid({ name: "stage", project: undefined, deleteProject: true }),
  ).toMatchObject({
    name: "Stage",
    going: "Being removed",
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
  ).toBe("Behind release · Update pressed · by Ada");
  expect(stageDeploysOf({ ...branch, source: { kind: "main" } }, nameOf)).toBeUndefined();
});

// witness: apps/web/src/zerops/stage.logic.ts | before.sha === sha && → before.sha !== "" &&
it("CDS-STAGE-LEFT: A branch Stage's Deploys says first, in HQ's words, that a service was left on the version put there by hand, and says nothing of a deploy that gave way to other code or that a newer deploy followed; breaks: Deploys says Update pressed as if the whole Stage took it", () => {
  const sha = "0123456789abcdef0123456789abcdef01234567";
  const stage = {
    source: { kind: "branch" as const, branch: "release" },
    follow: { afterMerge: "every-push", may: [] },
    selection: [
      { repo: "app", sha, cause: "update", by: "u-ada", at: null, sourceSha: sha, behind: false },
    ],
    may: [],
  };
  const why = "web runs another version than Mate put there last, so it was left as it is";
  const job = {
    id: "1",
    kind: "deploy",
    service: "web",
    sha,
    state: "live",
    reason: null,
    supersededBy: null,
  } as unknown as HqJob;
  const left = { ...job, id: "2", state: "superseded", supersededBy: "1", reason: why } as HqJob;
  const line = (...jobs: ReadonlyArray<HqJob>) =>
    stageDeploysOf(stage, () => "Ada", jobs)?.[0]?.line;
  const whole = "Update pressed · by Ada";
  expect(line(left, job)).toBe(`${why} · ${whole}`);
  expect(line(left, { ...job, sha: "f".repeat(40) })).toBe(whole);
  expect(line({ ...job, id: "3" }, left, job)).toBe(whole);
  expect(line()).toBe(whole);
});

// witness: apps/web/src/zerops/stage.logic.ts |   const going = standing.kind === "going" || (started !== undefined && failed === undefined); →   const going = started !== undefined && failed === undefined;
it("CDS-STAGE-REMOVAL-STANDS: A Stage HQ shows being removed holds its Remove for every reader and after a reload, and a removal HQ shows failed is said until this page starts a newer one; breaks: a reload during removal offers Remove again", () => {
  // Reloaded, or another device: HQ's standing alone holds it.
  expect(stageRemovalStands({ kind: "going", id: "op-1" }, undefined).going).toBe(true);
  // Taken here, before HQ's navigation shows it.
  expect(stageRemovalStands({ kind: "none" }, "op-2")).toEqual({ going: true, failed: undefined });
  const failure = {
    kind: "failed",
    id: "op-1",
    failure: {
      step: "delete_project",
      code: "zerops_refused",
      at: "2026-12-21T10:00:00Z",
      origin: "zerops",
    },
  } as const;
  // The failure HQ shows, to whoever reads the page.
  expect(stageRemovalStands(failure, undefined)).toEqual({ going: false, failed: failure });
  expect(stageRemovalStands(failure, "op-1")).toEqual({ going: false, failed: failure });
  // A newer start of this page is going, the old failure no longer said.
  expect(stageRemovalStands(failure, "op-2")).toEqual({ going: true, failed: undefined });
  expect(stageRemovalStands({ kind: "none" }, undefined)).toEqual({
    going: false,
    failed: undefined,
  });
});

// witness: apps/web/src/zerops/stage.logic.ts |   return shown ? null : words; →   return words;
it("CDS-STAGE-TROUBLE: A Stage's setting that got no answer says so until the Stage shows what was asked, and a refusal stays while the Stage is as it was; breaks: the page doubts a change it already shows", () => {
  const words = "No answer. It may have gone through anyway.";
  const rule = { words, asked: { what: "rule", value: "every-push" } } as const;
  const source = { words, asked: { what: "source", branch: null } } as const;
  const followed = { ...demo, follow: { ...demo.follow, afterMerge: "every-push" } };
  const onMain: HqStage = { ...demo, source: { kind: "main" } };
  expect([
    stageTroubleSaid(null, demo),
    stageTroubleSaid(rule, demo),
    stageTroubleSaid(rule, followed),
    stageTroubleSaid(source, demo),
    stageTroubleSaid(source, onMain),
  ]).toEqual([null, words, null, words, null]);
});

// witness: apps/web/src/zerops/stage.logic.ts | ? MOVED_AWAY_REMOVAL_BODY → ? ""
it("CDS-STAGE-REMOVAL-MOVED: Removing a Stage another organization has says nothing is deleted there, its own Mate included; breaks: the dialog says its project and data go", () => {
  const said = stageRemovalSaid({
    name: "Demo",
    project: "almanac-demo",
    deleteProject: true,
    movedAway: true,
    mate: "Rhea",
  });
  expect(said.line).toBe("It goes from this organization only");
  expect(said.words.body).toBe(
    "Demo holds its own Mate Rhea, which goes with it. This removes it from this organization. Nothing is deleted in the organization that has the project now. Production, the merged code and every change stay as they are.",
  );
});

// witness: apps/web/src/zerops/stage.logic.ts | (environment.stage !== undefined || environment.elsewhereSince !== undefined) → environment.stage !== undefined
it("CDS-MOVED-REMOVABLE: A Stage another organization has now is removed from its page though HQ sends no Stage record for it; breaks: its settings page is empty and its row stays on the project for good", () => {
  expect(isRemovableStage({ tier: "stage", elsewhereSince: "2026-12-31T14:01:04.000Z" })).toBe(
    true,
  );
  expect(isRemovableStage({ tier: "stage", stage: demo })).toBe(true);
  expect(isRemovableStage({ tier: "stage" })).toBe(false);
  expect(isRemovableStage({ tier: "production", elsewhereSince: "2026-12-31" })).toBe(false);
});

// witness: apps/web/src/zerops/stage.logic.ts | if (!recipeHead) return undefined; → if (recipeHead === "") return undefined;
it("CDS-PJ-PRESS: A Stage without a reviewed revision cannot send an unversioned start", () => {
  expect(stageStartOf(NEW_STAGE_DRAFT, undefined)).toBeUndefined();
});
