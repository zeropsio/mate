import { KeptGitQuestion } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { unlistedQuestion } from "~/design/git.fixtures";
import { expect, it } from "vite-plus/test";
import { keptCodeConfirm, keptCodeLine } from "./KeptGitQuestions.logic.ts";

// witness: apps/web/src/components/zerops/KeptGitQuestions.logic.ts | count === 0 → count < 0
it("MN80: The menu says how many kept-code questions are open in one line and none when there is none; breaks: the menu offers the answer in a second place, or says nothing while a question waits", () => {
  expect(keptCodeLine(0)).toBeUndefined();
  expect(keptCodeLine(1)).toBe("1 question about kept code");
  expect(keptCodeLine(3)).toBe("3 questions about kept code");
});

// witness: apps/web/src/components/zerops/KeptGitQuestions.logic.ts | if (setup) → if (setup && repos.length > 0)
it("MN-KEPT-NAMES: Delete code names every repository, setup and environment or warns when HQ omits details; breaks: a person deletes files or records without knowing it", () => {
  const question = Schema.decodeSync(KeptGitQuestion)(unlistedQuestion);
  const prompt = "Delete Lost project and everything it holds, including these files and records?";
  const closing =
    "This permanently deletes the project with its tasks, changes and releases in Mate. Repositories and sites elsewhere stay.";
  expect(keptCodeConfirm(question)).toEqual({
    prompt,
    items: [
      "Repositories admin, api, docs, mailer, search, web and worker, with their history",
      "Setup files for Mate, Stage and Production",
      "Git Stage preview and its push history",
      "The record of Production outside Zerops, production",
      "The record of Stage on Zerops, sandbox",
    ],
    closing,
  });
  const empty = { appName: question.appName, repos: [], setup: false, environments: [] };
  expect(keptCodeConfirm({ ...empty, setup: true })).toEqual({
    prompt,
    items: ["Setup files for Mate, Stage and Production"],
    closing,
  });
  expect(keptCodeConfirm({ ...empty, repos: ["web"] }).items).toEqual([
    "Repository web, with its history",
  ]);
  expect(keptCodeConfirm(empty)).toEqual({
    prompt: "Delete Lost project and everything it holds in Mate?",
    items: [],
  });
  const appName = question.appName;
  for (const partial of [
    { appName },
    { appName, repos: ["web"] },
    { appName, repos: [], setup: false },
    { appName, repos: [], environments: [] },
    { appName, setup: false, environments: [] },
  ]) {
    expect(keptCodeConfirm(partial)).toEqual({
      prompt:
        "Delete Lost project and everything it holds in Mate, including any repositories, setup files and environment records?",
      items: [],
    });
  }
});
