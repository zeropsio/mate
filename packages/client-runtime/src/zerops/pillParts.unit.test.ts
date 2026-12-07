import { expect, it } from "vite-plus/test";

import { pillParts, type PillHere } from "./pillParts.ts";

const ids = (parts: ReturnType<typeof pillParts>) => parts.map((part) => part.id);

// witness: packages/client-runtime/src/zerops/pillParts.ts | const ORDER = ["mate", "board", "project", "release", "panel"] as const; → const ORDER = ["board", "mate", "project", "release", "panel"] as const;
it("ZV549: A project's pill stands its parts in one order, the Mate, the Board, the project and Release, and the side panel press last only where a conversation offers it; breaks: the Board stands before the Mate, or the side panel press stands on a pill that offers none", () => {
  expect(ids(pillParts({ here: "mate", mate: true, project: true, panel: true }))).toEqual([
    "mate",
    "board",
    "project",
    "release",
    "panel",
  ]);
  expect(ids(pillParts({ here: "board", mate: true, project: true, panel: false }))).toEqual([
    "mate",
    "board",
    "project",
    "release",
  ]);
});

// witness: packages/client-runtime/src/zerops/pillParts.ts | project: "go", → project: "unfold",
it("ZV550: The pill lights the one level the person stands on; there the Mate's press unfolds its work, the Board's does nothing and the project's goes to its Overview, while every other level's press goes there; breaks: on the project's page its press opens a popover instead of its Overview, or the Board's press on the Board goes elsewhere", () => {
  const table: ReadonlyArray<
    readonly [PillHere, Record<"mate" | "board" | "project", readonly [boolean, string]>]
  > = [
    ["mate", { mate: [true, "unfold"], board: [false, "go"], project: [false, "go"] }],
    ["board", { mate: [false, "go"], board: [true, "none"], project: [false, "go"] }],
    ["project", { mate: [false, "go"], board: [false, "go"], project: [true, "go"] }],
    [null, { mate: [false, "go"], board: [false, "go"], project: [false, "go"] }],
  ];
  for (const [here, expected] of table) {
    const levels = Object.fromEntries(
      pillParts({ here, mate: true, project: true, panel: true }).flatMap((part) =>
        "here" in part ? [[part.id, [part.here, part.press]]] : [],
      ),
    );
    expect(levels, String(here)).toEqual(expected);
  }
});

// witness: packages/client-runtime/src/zerops/pillParts.ts | mate: input.mate, → mate: true,
it("ZV551: Without a current Mate the pill stands no Mate part, and the Board, the project and Release keep their order; breaks: a pill with no Mate stands an empty Mate part ahead of the Board", () => {
  expect(ids(pillParts({ here: null, mate: false, project: true, panel: false }))).toEqual([
    "board",
    "project",
    "release",
  ]);
});
