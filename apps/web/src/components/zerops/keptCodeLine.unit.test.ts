import { expect, it } from "vite-plus/test";
import { keptCodeAsk, keptCodeConfirm, keptCodeLine } from "./KeptGitQuestions.logic.ts";

// witness: apps/web/src/components/zerops/KeptGitQuestions.logic.ts | count === 0 → count < 0
it("MN80: The menu says how many kept-code questions are open in one line and none when there is none; breaks: the menu offers the answer in a second place, or says nothing while a question waits", () => {
  expect(keptCodeLine(0)).toBeUndefined();
  expect(keptCodeLine(1)).toBe("1 question about kept code");
  expect(keptCodeLine(3)).toBe("3 questions about kept code");
});

// witness: apps/web/src/components/zerops/KeptGitQuestions.logic.ts | "any repository the project has with its history, and " → ""
// witness: apps/web/src/components/zerops/KeptGitQuestions.logic.ts | repos.length === 0 → false
it("MN-KEPT-NAMES: Delete code names every repository it deletes and what of the project goes with them and what stays, and says there may be some where HQ names none; breaks: a person deletes code without knowing it", () => {
  const says = (what: string) =>
    `Delete code permanently deletes ${what}the project's tasks, changes and releases in Mate. Repositories on GitHub and sites outside Zerops stay.`;
  expect(keptCodeConfirm({ repos: ["site"] })).toBe(
    says("the repository site with its history, and "),
  );
  expect(keptCodeConfirm({ repos: ["admin", "api", "web"] })).toBe(
    says("the repositories admin, api and web with their history, and "),
  );
  expect(keptCodeConfirm({ repos: [] })).toBe(says(""));
  expect(keptCodeConfirm({})).toBe(says("any repository the project has with its history, and "));
});

// witness: apps/web/src/components/zerops/KeptGitQuestions.logic.ts | target !== "zerops" → target === "git"
it("MN-KEPT-OUTSIDE: Where a Stage or Production outside Zerops is still there, the question says the project has none left in Zerops and Delete code names the environments among what it deletes; breaks: the question says no Stage or Production is left while one is, and Delete takes it unsaid", () => {
  const asked = (...targets: ReadonlyArray<"git" | "outside" | "zerops">) => ({
    appName: "Shop",
    repos: ["site"],
    environments: targets.map(
      (target) => ({ id: target, name: target, tier: "stage", target }) as const,
    ),
  });
  for (const target of ["git", "outside"] as const) {
    expect(keptCodeAsk(asked("zerops", target))).toBe(
      "Shop has no project left in Zerops. Keep its code?",
    );
    expect(keptCodeConfirm(asked(target))).toBe(
      "Delete code permanently deletes the repository site with its history, and the project's tasks, changes, releases and environments in Mate. Repositories on GitHub and sites outside Zerops stay.",
    );
  }
  for (const none of [asked(), asked("zerops"), { appName: "Shop", repos: ["site"] }]) {
    expect(keptCodeAsk(none)).toBe("Shop has no Mate, Stage or Production left. Keep its code?");
    expect(keptCodeConfirm(none)).toContain("tasks, changes and releases in Mate.");
  }
});
