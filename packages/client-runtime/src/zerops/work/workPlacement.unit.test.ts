import { expect, it } from "vite-plus/test";

import { placeWork, type PlacementTurn } from "./workPlacement.ts";

const turn = (key: string, changedFiles: boolean, left: ReadonlyArray<string> = []) =>
  ({ key, changedFiles, left }) satisfies PlacementTurn;

// witness: packages/client-runtime/src/zerops/work/workPlacement.ts | if (turns[index]?.changedFiles === true) return index; → if (turns[index]?.changedFiles === false) return index;
it("WSA123: A work card stands at the earliest turn that changed files after the previous card's turn, up to the turn that left its change, or that span's latest turn where none changed files; work with no Draft yet takes the same rule up to the latest turn; breaks: a card jumps when its Draft opens, or lands under talk before the work began", () => {
  const cases = [
    {
      turns: [turn("ask", false), turn("build", true), turn("open", false, ["web#11"])],
      changes: [["web#11", "build"]],
      draftless: "open",
    },
    {
      turns: [turn("talk", false), turn("open", false, ["web#11"])],
      changes: [["web#11", "open"]],
      draftless: "open",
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
        ["web#12", "second"],
      ],
      draftless: "open",
    },
    {
      turns: [turn("first", true, ["web#11"]), turn("talk", false), turn("more", true)],
      changes: [["web#11", "first"]],
      draftless: "more",
    },
    { turns: [turn("talk", false), turn("build", true)], changes: [], draftless: "build" },
    { turns: [], changes: [], draftless: null },
  ] as const;
  for (const { turns, changes, draftless } of cases) {
    const placed = placeWork(turns);
    expect([...placed.changes]).toEqual(changes);
    expect(placed.draftless).toBe(draftless);
  }
});
