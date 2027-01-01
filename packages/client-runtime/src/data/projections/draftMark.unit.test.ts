import { GITHUB_REPAIR_MOVES } from "@t3tools/shared/hqWork";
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
it("PJ303: A Draft's mark stands where its card stands for the reader, its stop, its ink with failed its own and whether its step is the reader's, and carries a short word only while it is open and only where its card says one: none once it is merged, and none where its step is the reader's and its card says it with its press alone; breaks: a Draft ready for the reader's press says Ready to merge at the end of a row whose mark already says it waits on them, or an open Draft its Mate works on, or one that failed, has no word", () => {
  const draft = (number: number, answer: "working" | "mergeableAuthor" | "failed") =>
    navigationStandingLiteral(number, `Draft ${String(number)}`, standingLiterals[answer]);
  const rows = [draft(1, "working"), draft(2, "mergeableAuthor"), draft(3, "failed")];
  const merged = { ...changeNoticeLiterals.merged, number: 9 };
  const reading = handedReading({
    rows,
    ended: [...rows.map((row) => changeDetailLiteral(row)), merged],
    mate: { id: "mate", name: "Opal", tint: "violet" },
    userId: "ada",
    people: { ada: "Ada" },
  });
  const mark = (number: number) => {
    const found = draftMarkOf(reading, number);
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

// witness: packages/client-runtime/src/data/projections/work/draftMark.ts | (running ?? workPhaseLine(line.step)) → workPhaseLine(line.step)
it("PJ-DRAFT-MERGING: A change nothing holds and HQ merges by itself says in its mark what its card's seat says, Merging…; breaks: the menu says #98 ready to merge beside a card that is merging it", () => {
  const row = {
    ...navigationStandingLiteral(1, "Menu", {
      ...standingLiterals.mergeableAuthor,
      asks: false,
      next: { who: null, move: "wait-merge" },
    }),
    automaticMerge: true,
  };
  const reading = handedReading({
    rows: [row],
    ended: [changeDetailLiteral(row)],
    mate: { id: "mate", name: "Opal", tint: "violet" },
    userId: "ada",
    people: { ada: "Ada" },
  });
  const mark = draftMarkOf(reading, 1);
  expect([mark?.word, mark?.waits]).toEqual(["Merging…", false]);
});

// witness: packages/client-runtime/src/data/projections/work/draftMark.ts | open && move !== undefined && repo !== undefined → open && move === "reconnect" && repo !== undefined
it("PJ-DRAFT-HOLD: A Draft's mark carries what holds it where the reader's one press frees every Draft its repository holds alike (GitHub's lost connection, its Reconnect), and none for any other step; breaks: a list of several Drafts held by GitHub's lost connection cannot say it once, and repeats it on every row", () => {
  const held = navigationStandingLiteral(1, "Menu", standingLiterals.blockedGitHubDisconnected);
  const rows = [
    held,
    ...GITHUB_REPAIR_MOVES.map((kind, index) => ({
      ...held,
      number: index + 3,
      next: { who: "structure-writers" as const, move: kind },
      work: { ...held.work!, key: `c:${index + 3}`, ask: { kind, since: held.updatedAt } },
    })),
    navigationStandingLiteral(2, "FAQ", standingLiterals.mergeableAuthor),
  ];
  const reading = handedReading({
    rows,
    ended: rows.map((row) => changeDetailLiteral(row)),
    mate: { id: "mate", name: "Opal", tint: "violet" },
    userId: "ada",
    people: { ada: "Ada" },
  });
  expect(GITHUB_REPAIR_MOVES.map((_, i) => draftMarkOf(reading, i + 3)?.hold?.need)).toEqual(
    GITHUB_REPAIR_MOVES,
  );
  expect([draftMarkOf(reading, 1)?.hold, draftMarkOf(reading, 2)?.hold]).toEqual([
    { need: "reconnect", cause: "GitHub disconnected", press: "Reconnect GitHub…", repo: "web" },
    undefined,
  ]);
});
