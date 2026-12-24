import { expect, it } from "vite-plus/test";

import { fileSaid, heardOf, wentApart, type FileHeard } from "./fileLine";

// witness: apps/web/src/components/zerops/designs/people/fileLine.ts | if (canvas?.backable === true) return { say: null, offer: true }; → void canvas;
it("PPL-FILELINE: One file's happening told by the Mate and the canvas is one line: the canvas's with its press where it can bring it back, in whichever order the two came; the Mate's where the canvas cannot; breaks: Ben reads the Mate's note with no press while his typed words are in no save", () => {
  const mate = "Ana deleted “r1”, which you changed.";
  const canvas = { line: "Ana deleted “r1”, which you changed.", backable: true };
  const heard = (...steps: ReadonlyArray<Partial<FileHeard>>) =>
    fileSaid(steps.reduce<FileHeard | null>((was, now) => heardOf(was, now), null)!);
  expect([
    // The clash first, then the files.
    heard({ mate }, { canvas }),
    // The files first, then the clash.
    heard({ canvas }, { mate }),
    // Nothing the canvas can bring back.
    heard({ mate }, { canvas: { ...canvas, backable: false } }),
    // The Mate alone.
    heard({ mate }),
    // The canvas alone, nothing to bring back.
    heard({ canvas: { ...canvas, backable: false } }),
  ]).toEqual([
    { say: null, offer: true },
    { say: null, offer: true },
    { say: mate, offer: false },
    { say: mate, offer: false },
    { say: canvas.line, offer: false },
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/fileLine.ts | (clash.kind === "gone" || clash.kind === "undone") && → (clash.kind === "gone" || clash.kind === "undone" || clash.kind === "since") &&
it("PPL-FILELINESPLIT: Of a file's notes only what went of mine with another's deletion waits for the canvas's own line; an undo not taken beside it is said as it comes, and neither is lost; breaks: Ben's Not taken back vanishes behind the canvas's offer", () => {
  const ben = { kind: "person", id: "ben" };
  const ana = { kind: "person", id: "ana" };
  const { went, rest } = wentApart(
    [
      { kind: "gone", lost: [ben] },
      { kind: "since", lost: [ben] },
      { kind: "both", lost: [ben] },
      { kind: "gone", lost: [ana] },
    ],
    "ben",
  );
  expect([went.map(({ kind }) => kind), rest.map(({ kind }) => kind)]).toEqual([
    ["gone"],
    ["since", "both", "gone"],
  ]);
});
