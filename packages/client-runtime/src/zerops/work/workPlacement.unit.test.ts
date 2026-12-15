import { expect, it } from "vite-plus/test";

import { placeWork, type PlacementTurn } from "./workPlacement.ts";

const turn = (key: string, changedFiles: boolean, left: ReadonlyArray<string> = []) =>
  ({ key, changedFiles, left, works: [], opensTask: false }) satisfies PlacementTurn;
/** A turn that works on changes without leaving them: at work on them now, or it was. */
const works = (key: string, changedFiles: boolean, on: ReadonlyArray<string>) =>
  ({ ...turn(key, changedFiles), works: on }) satisfies PlacementTurn;
/** A turn a task's brief opened. */
const task = (key: string, changedFiles: boolean, left: ReadonlyArray<string> = []) =>
  ({ ...turn(key, changedFiles, left), opensTask: true }) satisfies PlacementTurn;

// witness: packages/client-runtime/src/zerops/work/workPlacement.ts | index < first && turn.left.length > 0 → index < first && turn.left.length < 0
it("WSA159: A change's card stands at the turn that last left it, under the Mate's latest words about it, and its work counts from the earliest turn that changed files after the latest earlier turn that left a change, from the latest task's opening on; work with no Draft yet stands at the latest turn; breaks: a Draft's Accept stands above the message that says it is ready, or a card stays under an earlier turn while the Mate works on it again, or a later Draft's Worked time counts the turns that fixed an earlier one", () => {
  const cases = [
    // Worked in one turn, the Draft opened in the next: the card follows the Draft.
    {
      turns: [turn("ask", false), turn("work", true), turn("open", false, ["web#11"])],
      changes: [["web#11", "open"]],
      began: [["web#11", "work"]],
      draftless: "open",
    },
    // Asked to change it: the turn that pushed again carries the card down; talk leaves it there.
    {
      turns: [
        turn("first", true, ["web#11"]),
        turn("talk", false),
        turn("fix", true, ["web#11"]),
        turn("question", false),
      ],
      changes: [["web#11", "fix"]],
      began: [["web#11", "first"]],
      draftless: "question",
    },
    {
      turns: [
        turn("first", true, ["web#11"]),
        turn("talk", false),
        turn("second", true),
        turn("open", false, ["web#12"]),
      ],
      changes: [
        ["web#11", "first"],
        ["web#12", "open"],
      ],
      began: [
        ["web#11", "first"],
        ["web#12", "second"],
      ],
      draftless: "open",
    },
    // #11 fixed after it opened, then #12 made: #12's work is its own turn alone.
    {
      turns: [
        turn("work", true),
        turn("open", false, ["web#11"]),
        turn("fix", true, ["web#11"]),
        turn("next", true),
        turn("open12", false, ["web#12"]),
      ],
      changes: [
        ["web#11", "fix"],
        ["web#12", "open12"],
      ],
      began: [
        ["web#11", "work"],
        ["web#12", "next"],
      ],
      draftless: "open12",
    },
    // Back on #11 before the task: the task's work begins in its own turns.
    {
      turns: [
        turn("first", true, ["web#11"]),
        turn("again", true),
        task("brief", true),
        turn("open", false, ["web#12"]),
      ],
      changes: [
        ["web#11", "first"],
        ["web#12", "open"],
      ],
      began: [
        ["web#11", "first"],
        ["web#12", "brief"],
      ],
      draftless: "open",
    },
    { turns: [turn("talk", false), turn("work", true)], changes: [], began: [], draftless: "work" },
    { turns: [], changes: [], began: [], draftless: null },
  ] as const;
  for (const { turns, changes, began, draftless } of cases) {
    const placed = placeWork(turns);
    expect({
      changes: [...placed.changes],
      began: [...placed.began],
      draftless: placed.draftless,
    }).toEqual({ changes, began, draftless });
  }
});

// witness: packages/client-runtime/src/zerops/work/workPlacement.ts | for (const key of turn.left) { → for (const key of turn.left.slice(-1)) {
it("WSA169: A turn that left two Drafts holds each one's card until a later turn leaves that one again, and the other card stays under it; breaks: a message that asked for two things leaves one card, or both cards follow the one Draft the Mate worked on again", () => {
  const placed = placeWork([
    turn("both", true, ["web#14", "web#15"]),
    turn("talk", false),
    turn("again", true, ["web#15"]),
    turn("question", false),
  ]);
  expect([...placed.changes]).toEqual([
    ["web#14", "both"],
    ["web#15", "again"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workPlacement.ts | for (const key of turn.works) if (firstLeft.has(key)) → for (const key of turn.works) if (!firstLeft.has(key))
it("WSA-CARDFOLLOWSWORK: A Draft's card stands at the turn at work on it from that turn's first second, before it pushes anything, stays there once that turn ends without a push, and moves on with the next turn that works on it; a turn that works on a change before any turn left it holds no card of it; breaks: the card stays above the person's feedback while the Mate reworks the Draft at the conversation's end, or it jumps back up when the turn ends without a push", () => {
  const place = (turns: ReadonlyArray<PlacementTurn>) => [...placeWork(turns).changes];
  const opened = [turn("open", true, ["web#25"]), turn("feedback", false)];
  expect({
    atWork: place([...opened, works("rework", true, ["web#25"])]),
    endedUnpushed: place([...opened, works("rework", true, ["web#25"]), turn("talk", false)]),
    later: place([
      ...opened,
      works("rework", true, ["web#25"]),
      turn("talk", false),
      works("again", false, ["web#25"]),
    ]),
    beforeLeft: place([works("aimed", false, ["web#25"]), turn("open", true, ["web#25"])]),
  }).toEqual({
    atWork: [["web#25", "rework"]],
    endedUnpushed: [["web#25", "rework"]],
    later: [["web#25", "again"]],
    beforeLeft: [["web#25", "open"]],
  });
});
