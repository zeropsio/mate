import { describe, expect, it } from "vite-plus/test";

import { designOps, fileNow, idsOf, needsMadeBy, type Op, type OpStep } from "./ops.ts";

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
  // witness: packages/shared/src/design/ops.ts |         willSave(their, step), →         true,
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
    const gone = step("nora.t0", 3, {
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
      const atNora = designOps({
        project: new Map([[FILE, start]]),
        holds: new Map(),
        known: [],
        seat: "nora",
        mine: [gone],
        theirs: [drag, back],
      });
      const waits = atNora.waiting.length > 0;
      expect({ waits, jadeSaves: needsMadeBy(gone, [drag, back]) }).toEqual({
        waits,
        jadeSaves: waits,
      });
    }
  });
  // witness: packages/shared/src/design/ops.ts |         for (const page of pages) →         for (const page of pages.slice(-1))
  it("DSG-OPS-MADEBACKTWICE: A page its maker took back stands while another's later work on it stands, also when a later make of its name is made and taken back too: Ana makes s13 and takes it back, Ben, who saw her page, draws a box on it, Juno's agent makes s13 anew and takes that back, and Ana's page stands with Ben's box; breaks: the agent's undo of its own page takes Ana's page and Ben's box with it, for everybody", () => {
    const file = "s13.html";
    const ana = '<title>Ana</title>\n<body>\n  <div class="k13">K13</div>\n</body>\n';
    const agent = '<title>Agent</title>\n<body>\n  <div class="a">Agent</div>\n</body>\n';
    const steps: ReadonlyArray<OpStep> = [
      { seat: "nora.t0", clock: 1, file, ops: [{ op: "make", file, text: ana }] },
      { seat: "nora.t0", clock: 2, file, ops: [{ op: "undo", of: { seat: "nora.t0", clock: 1 } }] },
      {
        seat: "jade.t1",
        clock: 3,
        file,
        ops: [
          {
            op: "insert",
            id: "s:jade.t1:3:0",
            parent: "body",
            after: "s:nora.t0:1:0",
            html: '<div class="ben">Ben</div>',
          },
        ],
      },
      { seat: "juno", clock: 4, file, ops: [{ op: "make", file, text: agent }] },
      { seat: "juno", clock: 6, file, ops: [{ op: "undo", of: { seat: "juno", clock: 4 } }] },
    ];
    const page = fileNow(file, null, steps).file;
    expect(page?.text).toContain(">K13<");
    expect(page?.text).toContain(">Ben<");
  });
});
