import { expect, it } from "vite-plus/test";

import { fileSaid, heardOf, wentApart, type FileHeard } from "./fileLine";

// witness: apps/web/src/components/zerops/designs/people/fileLine.ts |     ...(canvas === null || canvas.ids.some((id) => gone.has(id)) →     ...(canvas === null
it("PPL-FILELINE: Who deleted what of mine is said once, in the Mate's words, with the canvas's press where the canvas holds every thing it names to bring back, in whichever order the two came; the canvas alone tells only another happening, a look of mine set otherwise, and a look of a thing the Mate says was deleted is no note of its own; breaks: Ben is offered his move back on a box Ana deleted, beside the line that says she deleted it", () => {
  const mate = { line: "Ana deleted “r1”, which you changed.", ids: ["c:1:4"] };
  const back = { ids: ["c:1:4"], backable: true };
  const look = (id: string) => ({
    line: "Ana changed the look of “h2” on Home after you did.",
    ids: [id],
    backable: true,
  });
  const heard = (...steps: ReadonlyArray<Partial<FileHeard>>) =>
    fileSaid(steps.reduce<FileHeard | null>((was, now) => heardOf(was, now), null)!);
  expect([
    // The Mate's word first, then what the canvas holds, and the other way round.
    heard({ mate }, { back }),
    heard({ back }, { mate }),
    // Nothing the canvas can bring back; an older Mate that names no ids.
    heard({ mate }, { back: { ...back, backable: false } }),
    heard({ mate: { ...mate, ids: [] } }, { back }),
    // The Mate alone; what the canvas saw deleted alone is the Mate's to tell.
    heard({ mate }),
    heard({ back }),
    // Another happening, a look of another thing set otherwise: both, one press.
    heard({ mate }, { canvas: look("c:1:9") }),
    heard({ mate }, { canvas: look("c:1:9") }, { back }),
    // Her look of the very thing she then deleted: the Mate's line alone.
    heard({ canvas: look("c:1:4") }, { mate }),
    // The canvas alone.
    heard({ canvas: look("c:1:9") }),
  ]).toEqual([
    [{ of: "mate", press: true }],
    [{ of: "mate", press: true }],
    [{ of: "mate", press: false }],
    [{ of: "mate", press: false }],
    [{ of: "mate", press: false }],
    [],
    [
      { of: "mate", press: false },
      { of: "canvas", press: true },
    ],
    [
      { of: "mate", press: true },
      { of: "canvas", press: false },
    ],
    [{ of: "mate", press: false }],
    [{ of: "canvas", press: true }],
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/fileLine.ts | (clash.kind === "gone" || clash.kind === "undone" || clash.after === true) && → (clash.kind === "gone" || clash.kind === "undone" || clash.kind === "since") &&
it("PPL-FILELINESPLIT: Of a file's notes only what went of mine with another's deletion, or was set otherwise after me, waits for what the canvas holds to bring it back; an undo not taken beside it is said as it comes, and neither is lost; breaks: Ben's Not taken back vanishes behind the canvas's offer", () => {
  const ben = { kind: "person", id: "ben" };
  const ana = { kind: "person", id: "ana" };
  const { went, rest } = wentApart(
    [
      { kind: "gone", lost: [ben] },
      { kind: "since", lost: [ben] },
      { kind: "both", lost: [ben] },
      { kind: "gone", lost: [ana] },
      { kind: "both", after: true as const, lost: [ben] },
    ],
    "ben",
  );
  expect([went.map(({ kind }) => kind), rest.map(({ kind }) => kind)]).toEqual([
    ["gone", "both"],
    ["since", "both", "gone"],
  ]);
});
