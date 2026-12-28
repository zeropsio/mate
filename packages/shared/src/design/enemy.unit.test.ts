import { describe, expect, it } from "vite-plus/test";

import { fileNow, type OpStep } from "./ops.ts";

describe("the core's mends, against the orders that break them", () => {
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
