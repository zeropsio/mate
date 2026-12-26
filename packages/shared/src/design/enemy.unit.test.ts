import { describe, expect, it } from "vite-plus/test";

import { designOps, idsOf, needsMadeBy, type Op, type OpStep } from "./ops.ts";

const FILE = "home.html";
const page = (...lines: ReadonlyArray<string>) =>
  `<title>Guestbook</title>\n<body>\n${lines.map((line) => `  ${line}\n`).join("")}</body>\n`;
const project = (text: string) => ({ text, ids: idsOf(text, "p0") });
const step = (seat: string, clock: number, ...ops: ReadonlyArray<Op>): OpStep => ({
  seat,
  clock,
  file: FILE,
  ops,
});

describe("the core's mends, against the orders that break them", () => {
  // A step that waits on another seat's steps is saved once that seat's Mate saves them; a Mate whose ready steps change
  // nothing of the project saves them only where another's live step needs them (`needsMadeBy`, ProjectDesigns `needed`).
  it("DSG-OPS-DELETENOTMOVED: My deletion of a thing another moved and moved back, unsaved, never waits on a save nobody makes: where it waits on his steps, his Mate is asked to save them though they change nothing; breaks: Ben drags h3 into h4 and back (or takes the drag back), Ana deletes h3, and her deletion is saved only 45 s later, when Ben's steps are let go", () => {
    const start = project(page('<div class="h3">Three</div>', '<div class="h4">Four</div>'));
    const [h3, h4] = ["c:p0:0", "c:p0:1"];
    const drag = step("jade.t1", 1, {
      op: "move",
      id: h3,
      parent: h4,
      after: null,
      from: { parent: "body", after: null },
    });
    const gone = step("juno.t0", 3, {
      op: "delete",
      id: h3,
      was: '<div class="h3">Three</div>',
      ids: [h3],
      parent: "body",
      after: null,
    });
    for (const back of [
      step("jade.t1", 2, { op: "undo", of: { seat: "jade.t1", clock: 1 } }),
      step("jade.t1", 2, {
        op: "move",
        id: h3,
        parent: "body",
        after: null,
        from: { parent: h4, after: null },
      }),
    ]) {
      const atOpal = designOps({
        project: new Map([[FILE, start]]),
        holds: new Map(),
        known: [],
        seat: "juno",
        mine: [gone],
        theirs: [drag, back],
      });
      const waits = atOpal.waiting.length > 0;
      expect({ waits, jadeSaves: needsMadeBy(gone, [drag, back]) }).toEqual({
        waits,
        jadeSaves: waits,
      });
    }
  });
});
