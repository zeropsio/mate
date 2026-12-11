import { expect, it } from "vite-plus/test";
import { loadCompletedPhases } from "@t3tools/oxlint-plugin-t3code/exceptions";
import { growthProblems, rowProblems } from "./check-refusal-words.ts";

const on = (today: string) => loadCompletedPhases("/nonexistent", today);

const row = { code: "busy", reason: "", expires: "refusal-words" };

// witness: scripts/check-refusal-words.ts |     .filter((row) => !held.has(key(row))) →     .filter(() => false)
it("RW-LEDGER-SHRINKS: A code and reason the base's unworded list did not hold is refused, one it held passes, and a row whose migration's day has passed or that names no end is refused; breaks: HQ adds a reason, the builder lists it as unworded, and a person reads HQ refused this (code)", () => {
  expect(growthProblems([row], [row])).toEqual([]);
  expect(growthProblems([row, { ...row, code: "new_refusal" }], [row])).toEqual([
    'new_refusal <- "" is new: give it words in hq/refusals.ts instead',
  ]);
  expect(rowProblems([row], on("2027-02-27"))).toEqual([]);
  expect(rowProblems([row], on("2027-02-28"))).toEqual([
    'busy <- "": the refusal-words migration\'s day has passed; give it words',
  ]);
  expect(rowProblems([{ ...row, expires: "never" }], on("2027-02-27"))).toEqual([
    'busy <- "" names no end: its expires is not "refusal-words"',
  ]);
});
