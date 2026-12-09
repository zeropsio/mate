import { expect, it } from "vite-plus/test";

import {
  changeDetailLiteral,
  changeNoticeLiterals,
  navigationStandingLiteral,
  standingLiterals,
} from "../../zerops/standingLiterals.ts";
import { handedReading } from "./work/__fixtures__/handedWork.ts";
import { draftMarkOf } from "./work/draftMark.ts";

// witness: packages/client-runtime/src/data/projections/work/draftMark.ts |   const open = stop === 1 || stop === 2; →   const open = true;
it("PJ303: A Draft's mark stands where its card stands for the reader, its stop, its ink with failed its own and whether its step is the reader's, and carries its card's short word only while it is open, none where the step is the reader's; breaks: a merged Draft's mark carries a word told without the reader's clock, or an open Draft its Mate works on has none", () => {
  const draft = (number: number, answer: "working" | "mergeableAuthor" | "failed") =>
    navigationStandingLiteral(number, `Draft ${String(number)}`, standingLiterals[answer]);
  const rows = [draft(1, "working"), draft(2, "mergeableAuthor"), draft(3, "failed")];
  const merged = { ...changeNoticeLiterals.merged, repo: "web", number: 9 };
  const reading = handedReading({
    rows,
    ended: [...rows.map((row) => changeDetailLiteral(row)), merged],
    mate: { id: "mate", name: "Opal", tint: "violet" },
    userId: "ada",
    people: { ada: "Ada" },
  });
  const mark = (number: number) => {
    const found = draftMarkOf(reading, { repo: "web", number });
    return found === undefined
      ? undefined
      : { stop: found.stop, tone: found.tone, waits: found.waits, word: found.word !== undefined };
  };
  expect([mark(1), mark(2), mark(3), mark(9), mark(40)]).toEqual([
    { stop: 1, tone: "busy", waits: false, word: true },
    { stop: 2, tone: "attention", waits: true, word: false },
    { stop: 1, tone: "failed", waits: true, word: true },
    { stop: 3, tone: "ok", waits: false, word: false },
    undefined,
  ]);
});
