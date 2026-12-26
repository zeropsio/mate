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

const nb = "\u00a0";

// witness: packages/shared/src/design/words.ts | if ((x === y || u === v) && seq.slice(s, e).some(isWord)) { → if (x === y || u === v) {
it("DSG-WORDS-BLANKTYPED: A blank typed at the end of a line after the blank that stood there is the newer one: where another put a word in at that place meanwhile, the caret stands after both, so the next word is a word of its own; breaks: the next letter typed glues to the other's word (“ba”), one word of two people", () => {
  const laid = layWords([`Our menu${nb}`], [`Our menu${nb}${nb}`], [`Our menu${nb}a`], 10);
  expect(laid.runs).toEqual([`Our menu${nb}a${nb}`]);
  expect(laid.caret).toBe(11);
});

// witness: packages/shared/src/design/words.ts |               if (past) after.push(one); →               if (false) after.push(one);
it("DSG-WORDS-BESIDEONITSSIDE: Where a later change has a word another changed, a word that other put in beside it stands on the side it was put: the agent typed h1 over as a11h4, Ana typed w18 after it, Fern, unseen, typed h1 over as w15, and the line reads “w15 w18”; breaks: “w18 w15”, Ana's word thrown before the word she typed it after", () => {
  const rootOf = (word: string) => (word === "a11h4" ? "h1" : word);
  expect(layWords(["h1"], ["w15"], ["a11h4 w18"], null, rootOf).runs).toEqual(["w15 w18"]);
  expect(layWords(["h1"], ["w15"], ["w0 a11h4"], null, rootOf).runs).toEqual(["w0 w15"]);
});

// witness: packages/shared/src/design/words.ts |     if (isWord(keys.at(-1)) && isWord(piece[0])) keys.push(" "); →     if (false) keys.push(" ");
it("DSG-WORDS-NOGLUE: Two words that meet side by side from two hands keep a blank between them: Ana's word typed after a blank Ben's typing took away again stands beside his word; breaks: “peacha1”, one word of two", () => {
  expect(layWords([`X pe${nb}`], [`X pe${nb}a1`], ["X peach"]).runs).toEqual(["X peach a1"]);
});

// witness: packages/shared/src/design/words.ts |     keys.push(...piece); →     keys.push(...(isBlank(keys.at(-1)) && isBlank(piece[0]) ? piece.slice(1) : piece));
it("DSG-WORDS-SAMEBLANKS: Laying words together takes no blank away: what another typed with two blanks keeps both, so a field laid from the page reads it as the page does; breaks: the field holds one blank where its page holds two, and its next save says the person took a blank out beside the other's word, which then goes twice", () => {
  expect(layWords([`X${nb}`], [`X${nb}b1`], [`X${nb}${nb}a1`]).runs).toEqual([`X${nb}${nb}a1 b1`]);
});

// witness: packages/shared/src/design/words.ts |   if (!(span.exact && keys[out] === m.keys[place])) within = 0; →   within = 0;
it("DSG-WORDS-CARETINWORD: A caret inside a word the person is typing (at its start, glued to the next word; in its middle; at its end) stays between the same two letters while another's words come in before it, after it or right beside it; breaks: the caret jumps behind the word and the rest of the person's word goes in there (“b4c3999berry999peach”), broken for everybody", () => {
  const rows: ReadonlyArray<{
    mine: string;
    theirs: string;
    caret: number;
    runs: string;
    at: number;
  }> = [
    // Typing at a line's start, glued to its first word; another types at its end.
    {
      mine: "b4c3999berry tail",
      theirs: "c3999berry tail a4",
      caret: 2,
      runs: "b4c3999berry tail a4",
      at: 2,
    },
    // Another's word in before it.
    {
      mine: "b4c3999berry tail",
      theirs: "a4 c3999berry tail",
      caret: 2,
      runs: "a4 b4c3999berry tail",
      at: 5,
    },
    // In a word's middle, another's word right after it.
    {
      mine: "c39X99berry tail",
      theirs: "c3999berry a4 tail",
      caret: 4,
      runs: "c39X99berry a4 tail",
      at: 4,
    },
    // At its end.
    {
      mine: "c3999berryX tail",
      theirs: "c3999berry tail a4",
      caret: 11,
      runs: "c3999berryX tail a4",
      at: 11,
    },
  ];
  for (const { mine, theirs, caret, runs, at } of rows) {
    const laid = layWords(["c3999berry tail"], [mine], [theirs], caret);
    expect(laid.runs).toEqual([runs]);
    expect(laid.caret).toBe(at);
  }
});

// witness: packages/shared/src/design/words.ts |     theirsHere !== undefined && →     false &&
it("DSG-WORDS-NEWWORDHERE: Ben has typed a blank at the end to begin a new word when Ana's word comes in at that very place: her word stands before his caret, a blank after it, so his letters make a word of their own; breaks: his letters go in at the front of her word (“b1a0979olive”), one word of two people", () => {
  const laid = layWords([`Our menu${nb}`], [`Our menu${nb}`], [`Our menu${nb}a`], 9);
  expect(laid.runs).toEqual([`Our menu${nb}a `]);
  expect(laid.caret).toBe(11);
});
