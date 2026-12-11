import { expect, it } from "vite-plus/test";
import { branchRule, parseList } from "./sentence-list.ts";

// witness: scripts/sentence-list.ts |     .filter((entry) => !worded(entry.id) && !before.has(entry.id)) →     .filter((entry) => !worded(entry.id))
it("GA-WORDED-IDS: A branch that adds a numbered sentence id is refused, while an added word id and every numbered id its base holds pass; breaks: two branches write the same next number and the later landing goes red on a duplicate id", () => {
  const base = parseList("- AB5 — A landed sentence\n", "SENTENCES.md");
  const branch = parseList(
    "- AB5 — A landed sentence, reworded\n- AB-RETRY — A branch adds this\n- AB6 — And numbers this\n",
    "SENTENCES.md",
  );
  expect(branchRule(base, branch, "SENTENCES.md").map((problem) => problem.line)).toEqual([3]);
  expect(
    branchRule(
      undefined,
      parseList("- CD-FIRST — A new list's first\n", "SENTENCES.md"),
      "SENTENCES.md",
    ),
  ).toEqual([]);
});
