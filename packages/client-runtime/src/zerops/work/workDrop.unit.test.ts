import { expect, it } from "vite-plus/test";

import { KIT_CHANGE } from "../../data/projections/work/__fixtures__/changeSheet.ts";
import { pullRequestTextNotes } from "./changeSheetWords.ts";
import { workDropConfirmation } from "./workDrop.ts";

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
