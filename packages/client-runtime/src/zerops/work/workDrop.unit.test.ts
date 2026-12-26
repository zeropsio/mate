import { expect, it } from "vite-plus/test";

import { KIT_CHANGE } from "../../data/projections/work/__fixtures__/changeSheet.ts";
import { pullRequestTextNotes } from "./changeSheetWords.ts";
import { missedMergeOf } from "../githubWait.ts";
import { workAftermath, workDropConfirmation } from "./workDrop.ts";

const PULL = { number: 13, url: "https://github.com/acme/web/pull/13", state: "open" } as const;
const WITH_PULL = {
  ...KIT_CHANGE,
  repos: KIT_CHANGE.repos.map((repo) => ({ ...repo, pullRequest: PULL })),
};
const DROP = {
  press: "drop",
  write: {
    kind: "close-reviewed-change",
    link: { appId: KIT_CHANGE.appId, number: KIT_CHANGE.number },
    expectedVersion: 1,
  },
} as const;

const branchLine = (deletesBranch: boolean) =>
  workDropConfirmation({
    action: DROP,
    change: WITH_PULL,
    title: KIT_CHANGE.title,
    mateName: "Nova",
    deletesBranch,
    stage: "follows",
  }).consequences.find((line) => line.includes("pull request"));

// witness: packages/client-runtime/src/zerops/work/workDrop.ts | ${deletesBranch ? "is deleted" : "stays"} → is deleted
it("WSA-DROP-BRANCH: Drop's question says the GitHub branch stays by default and is deleted only where the application's setting says so", () => {
  expect(branchLine(false)).toBe("Its pull request on GitHub closes, and its branch there stays.");
  expect(branchLine(true)).toBe(
    "Its pull request on GitHub closes, and its branch there is deleted.",
  );
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | pullRequest?.state === "open" && pullRequest.textEditedSince !== undefined, → pullRequest?.state === "open",
it("WSA-PR-TEXT: A change whose open pull request's text people edited on GitHub says Mate no longer writes it, and one they did not edit says nothing", () => {
  expect(pullRequestTextNotes(WITH_PULL)).toEqual([]);
  const edited = {
    ...KIT_CHANGE,
    repos: KIT_CHANGE.repos.map((repo) => ({
      ...repo,
      pullRequest: { ...PULL, textEditedSince: "2026-12-12T18:00:00.000Z" },
    })),
  };
  expect(pullRequestTextNotes(edited)).toEqual([
    "The pull request's text on GitHub is now people's own, so Mate no longer writes it.",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workDrop.ts | landed.length === 0 ? undefined : → landed.length !== 0 ? undefined :
it("WSA-DROP-LANDED: After the Merge landed one repository and was refused in the next, Drop and a missed Merge name the repository on main and the rest as out; breaks: Drop says nothing of it reaches main and the Merge did not happen though the API is on main", () => {
  const [first] = KIT_CHANGE.repos;
  const partly = {
    ...KIT_CHANGE,
    repos: [
      { ...first!, repo: "acme/api", mergedSha: "a".repeat(40) },
      { ...first!, repo: "acme/web", mergedSha: null },
    ],
  };
  const reader = { mateName: "Nova", userId: "ada", person: () => undefined };
  const drop = workDropConfirmation({
    action: DROP,
    change: partly,
    title: KIT_CHANGE.title,
    mateName: "Nova",
    deletesBranch: false,
    stage: "follows",
  });
  expect(drop.consequences[0]).toMatch(
    /^What merged into acme\/api stays merged and now goes to Stage; the rest never reaches the merged code, Stage or Production\./,
  );
  expect(workAftermath(partly, true, KIT_CHANGE.title, reader, false)).toMatchObject({
    line: "Dropped. What merged into acme/api stays merged; Nova keeps the rest.",
  });
  const missed = missedMergeOf(
    {
      ...partly,
      acceptedVersion: { number: 2 },
      merge: {
        id: "merge-1",
        version: 2,
        by: "ada",
        state: "refused",
        reason: "main_moved",
        repo: "acme/web",
        repos: [],
      },
    },
    { kind: "main-moved" } as Parameters<typeof missedMergeOf>[1],
    reader,
  );
  expect(missed?.pressed).toBe("The Merge you pressed landed in acme/api, not in acme/web.");
  expect(
    workDropConfirmation({
      action: DROP,
      change: KIT_CHANGE,
      title: "",
      mateName: "Nova",
      deletesBranch: false,
      stage: "follows",
    }).consequences[0],
  ).toMatch(/^Nothing of it reaches the merged code/);
});

// witness: packages/client-runtime/src/zerops/work/workDrop.ts | stage === "none" ? → stage !== "none" ?
it("WSA-DROP-STAGE: Drop's question names Stage among the places the change never reaches only where the application has a Stage; breaks: a person whose application has no Stage is told the dropped work never reaches one", () => {
  const namesStage = (stage: "follows" | "none") =>
    /\bStage\b/u.test(
      workDropConfirmation({
        action: DROP,
        change: KIT_CHANGE,
        title: KIT_CHANGE.title,
        mateName: "Nova",
        deletesBranch: false,
        stage,
      }).consequences.join(" "),
    );
  expect({ withStage: namesStage("follows"), withoutStage: namesStage("none") }).toEqual({
    withStage: true,
    withoutStage: false,
  });
});

// witness: packages/client-runtime/src/zerops/work/workDrop.ts | stage === "follows" && stageWaitsForRest(change) → stage !== "none"
it("WSA-DROP-GOES: Drop's question says the merged part now goes to Stage only where a Stage takes merges by itself and a Merge in Mate landed that part; breaks: a person drops the rest and Stage changes unannounced, or they wait for a Stage that nothing moves", () => {
  const [first] = KIT_CHANGE.repos;
  const said = (stage: "none" | "follows" | "by-hand", landedOutside: boolean) =>
    workDropConfirmation({
      action: DROP,
      change: {
        ...KIT_CHANGE,
        repos: [
          { ...first!, repo: "acme/api", mergedSha: "a".repeat(40), landedOutside },
          { ...first!, repo: "acme/web", mergedSha: null },
        ],
      },
      title: KIT_CHANGE.title,
      mateName: "Nova",
      deletesBranch: false,
      stage,
    }).consequences[0]?.includes("now goes to Stage");
  expect({
    follows: said("follows", false),
    byHand: said("by-hand", false),
    none: said("none", false),
    onGithub: said("follows", true),
  }).toEqual({ follows: true, byHand: false, none: false, onGithub: false });
});
