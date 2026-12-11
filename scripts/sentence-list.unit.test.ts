import { expect, it } from "vite-plus/test";
import { branchRule, listOf, type Problem, type Titled } from "./sentence-list.ts";

const at = (title: string, line: number): Titled => ({ title, file: "a.unit.test.ts", line });

// witness: scripts/sentence-list.ts |     .filter((entry) => !worded(entry.id) && !before.has(entry.id)) →     .filter((entry) => !worded(entry.id))
it("GA-WORDED-IDS: A branch that adds a numbered sentence id is refused, while an added word id and every numbered id its base holds pass; breaks: two branches write the same next number and the later landing goes red on a duplicate id", () => {
  const base = listOf([at("AB5: A landed sentence", 1)]);
  const branch = listOf([
    at("AB5: A landed sentence, reworded", 1),
    at("AB-RETRY: A branch adds this", 2),
    at("AB6: And numbers this", 3),
  ]);
  expect(branchRule(base, branch).map((problem) => problem.line)).toEqual([3]);
  expect(branchRule(undefined, listOf([at("CD-FIRST: A new unit's first", 1)]))).toEqual([]);
});

// witness: scripts/sentence-list.ts | (?:-[A-Z][A-Z0-9]* → (?:-[A-Z0-9]+
it("GA-WORD-LETTER: A case whose word id starts with a digit is refused, while a word that starts with a letter and an id still numbered pass; breaks: `GA-67` passes as a word, and two branches both write it as the next number", () => {
  const problems: Problem[] = [];
  const list = listOf(
    [
      at("GA-67: Two branches can both write this", 1),
      at("GA-RETRY2: A word", 2),
      at("GA41: An id written before words", 3),
    ],
    problems,
  );
  expect(problems.map((problem) => problem.line)).toEqual([1]);
  expect(list.sentences.map((entry) => entry.id)).toEqual(["GA-RETRY2", "GA41"]);
});
