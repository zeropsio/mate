import { expect, it } from "vite-plus/test";

import { placeWork, type PlacementTurn } from "./workPlacement.ts";

const turn = (key: string, changedFiles: boolean, left: ReadonlyArray<string> = []) =>
  ({ key, changedFiles, left, opensTask: false }) satisfies PlacementTurn;
/** A turn a task's brief opened. */
const task = (key: string, changedFiles: boolean, left: ReadonlyArray<string> = []) =>
  ({ ...turn(key, changedFiles, left), opensTask: true }) satisfies PlacementTurn;

// witness: packages/client-runtime/src/zerops/work/workPlacement.ts | changes.set(key, turns[lastLeft.get(key)!]!.key); → changes.set(key, turns[start]!.key);
it("WSA159: A change's card stands at the turn that last left it, under the Mate's latest words about it, and its work counts from the earliest turn that changed files after the previous work began, from the latest task's opening on; work with no Draft yet stands at the latest turn; breaks: a Draft's Accept stands above the message that says it is ready, or a card stays under an earlier turn while the Mate works on it again", () => {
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

// witness: packages/client-runtime/src/zerops/work/workPlacement.ts |     [...firstLeft].filter(([key, first]) => lastLeft.get(key)! > first).map(([key]) => key), →     [...firstLeft].filter(([key, first]) => lastLeft.get(key)! >= first).map(([key]) => key),
it("WSA166: A change an earlier turn left too is placed as left again, one only its own turn left is not: its card under a later version is no first version; breaks: a Draft the person has tuned ten times opens as the whole card under every new version, or its first version shows as one quiet row nobody looks at", () => {
  const placed = placeWork([
    turn("first", true, ["web#11"]),
    turn("fix", true, ["web#11"]),
    turn("other", true, ["web#12"]),
  ]);
  expect([...placed.again]).toEqual(["web#11"]);
});
