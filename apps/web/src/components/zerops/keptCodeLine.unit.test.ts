import { expect, it } from "vite-plus/test";
import { keptCodeConfirm, keptCodeLine } from "./KeptGitQuestions.logic.ts";

// witness: apps/web/src/components/zerops/KeptGitQuestions.logic.ts | count === 0 → count < 0
it("MN80: The menu says how many kept-code questions are open in one line and none when there is none; breaks: the menu offers the answer in a second place, or says nothing while a question waits", () => {
  expect(keptCodeLine(0)).toBeUndefined();
  expect(keptCodeLine(1)).toBe("1 question about kept code");
  expect(keptCodeLine(3)).toBe("3 questions about kept code");
});

// witness: apps/web/src/components/zerops/KeptGitQuestions.logic.ts | repos.length > 5 → repos.length > 50
it("MN-KEPT-NAMES: The confirm of Delete code names the repositories it deletes for good, the first four and how many more past five, says when there is no code, and names none where HQ sent no list; breaks: a person deletes a repository they never read the name of", () => {
  const confirm = (repos?: ReadonlyArray<string>) =>
    keptCodeConfirm({ appName: "Shop", ...(repos === undefined ? {} : { repos }) });
  expect(confirm(["web"])).toBe("Delete Shop and its code? This permanently deletes web.");
  expect(confirm(["api", "web"])).toBe(
    "Delete Shop and its code? This permanently deletes api and web.",
  );
  expect(confirm(["web", "api", "worker", "docs", "a", "b", "c"])).toBe(
    "Delete Shop and its code? This permanently deletes web, api, worker, docs and 3 more repositories.",
  );
  expect(confirm([])).toBe("Delete Shop? It has no code.");
  expect(confirm()).toBe("Delete Shop and its code? This permanently deletes its repositories.");
});
