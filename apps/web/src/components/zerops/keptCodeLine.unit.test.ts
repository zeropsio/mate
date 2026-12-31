import { expect, it } from "vite-plus/test";
import { keptCodeConfirm, keptCodeLine } from "./KeptGitQuestions.logic.ts";

// witness: apps/web/src/components/zerops/KeptGitQuestions.logic.ts | count === 0 → count < 0
it("MN80: The menu says how many kept-code questions are open in one line and none when there is none; breaks: the menu offers the answer in a second place, or says nothing while a question waits", () => {
  expect(keptCodeLine(0)).toBeUndefined();
  expect(keptCodeLine(1)).toBe("1 question about kept code");
  expect(keptCodeLine(3)).toBe("3 questions about kept code");
});

// witness: apps/web/src/components/zerops/KeptGitQuestions.logic.ts | repos === undefined → false
// witness: apps/web/src/components/zerops/KeptGitQuestions.logic.ts | repos.length === 0 → false
it("MN-KEPT-NAMES: Delete code names every repository it deletes and what of the project goes with them and what stays, and says there may be some where HQ names none; breaks: a person deletes code without knowing it", () => {
  const says = (what: string) =>
    `Delete code permanently deletes ${what}the project's tasks, changes and releases in Mate. Repositories on GitHub and sites outside Zerops stay.`;
  expect(keptCodeConfirm(["site"])).toBe(says("the repository site with its history, and "));
  expect(keptCodeConfirm(["admin", "api", "web"])).toBe(
    says("the repositories admin, api and web with their history, and "),
  );
  expect(keptCodeConfirm([])).toBe(says(""));
  expect(keptCodeConfirm(undefined)).toBe(
    says("any repository the project has with its history, and "),
  );
});
