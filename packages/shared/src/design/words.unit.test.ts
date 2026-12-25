import { expect, it } from "vite-plus/test";

import type { WordRun } from "./model.ts";
import { layWords } from "./words.ts";

const bold = (...runs: ReadonlyArray<WordRun>): WordRun => ({ node: "b", runs });
const icon: WordRun = { node: "i", runs: [], kept: true };

// witness: packages/shared/src/design/words.ts | if (typeof run === "string") keys.push(...(run.match(/\s|\S+/gu) ?? [])); → if (typeof run === "string") keys.push(...Array.from(run));
it("DSG-WORDS-LAID: Two people's changes of one line both stand: what each put in stays, two puttings-in at one place stand the earlier first, what one took out goes and what the other typed beside it stays; where both changed the same word the later change has that word, whole; a caret stays at the letter it stood at; breaks: half a word joined to half another's, one person's words gone, or a caret thrown to the end of the line", () => {
  const rows: ReadonlyArray<{
    before: ReadonlyArray<WordRun>;
    mine: ReadonlyArray<WordRun>;
    theirs: ReadonlyArray<WordRun>;
    caret?: number;
    runs: ReadonlyArray<WordRun>;
    at?: number;
  }> = [
    // Both typed at the end: theirs first, mine after, each with its space.
    {
      before: ["Our menu for today"],
      mine: ["Our menu for today AAAx"],
      theirs: ["Our menu for today BBBx"],
      caret: 23,
      runs: ["Our menu for today BBBx AAAx"],
      at: 28,
    },
    // Both typed at the start.
    {
      before: ["Our menu"],
      mine: ["AAA Our menu"],
      theirs: ["BBB Our menu"],
      runs: ["BBB AAA Our menu"],
    },
    // One took a word out, the other typed right after it: the typing stays, one space between.
    {
      before: ["Our menu for today"],
      mine: ["Our menu for AAA today"],
      theirs: ["Our menu today"],
      runs: ["Our menu AAA today"],
    },
    // Both changed the same word: mine (the later) has it, whole, never "Todays".
    {
      before: ["Our menu for today"],
      mine: ["Our menu for todays"],
      theirs: ["Our menu for Today"],
      runs: ["Our menu for todays"],
    },
    // A word changed by one, words put in after it by the other.
    {
      before: ["Our menu for today"],
      mine: ["Our menu for tonight"],
      theirs: ["Our menu for today BBBx"],
      caret: 20,
      runs: ["Our menu for tonight BBBx"],
      at: 20,
    },
    // Theirs put in before the caret: the caret moves on with the letter it stood at.
    {
      before: ["Our menu for today"],
      mine: ["Our menu for today!"],
      theirs: ["Hi! Our menu for today"],
      caret: 9,
      runs: ["Hi! Our menu for today!"],
      at: 13,
    },
    // The same change on both sides is made once.
    {
      before: ["Our menu"],
      mine: ["Our menu AAA"],
      theirs: ["Our menu AAA"],
      runs: ["Our menu AAA"],
    },
    // An inline element and a thing among the words keep their places; words typed inside the bold.
    {
      before: ["Our ", bold("menu"), " for ", icon, " today"],
      mine: ["Our ", bold("menu AAA"), " for ", icon, " today"],
      theirs: ["Our ", bold("menu"), " for ", icon, " today BBB"],
      runs: ["Our ", bold("menu AAA"), " for ", icon, " today BBB"],
    },
    // A line break is a blank: words typed after it by one, before it by the other.
    {
      before: ["Our menu", { break: true }, "today"],
      mine: ["Our menu", { break: true }, "AAA today"],
      theirs: ["Our menu BBB", { break: true }, "today"],
      runs: ["Our menu BBB", { break: true }, "AAA today"],
    },
  ];
  for (const { before, mine, theirs, caret, runs, at } of rows) {
    const laid = layWords(before, mine, theirs, caret ?? null);
    expect(laid.runs).toEqual(runs);
    if (at !== undefined) expect(laid.caret).toBe(at);
  }
});
