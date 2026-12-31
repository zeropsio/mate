import { expect, it } from "vite-plus/test";

import { type StageRect, writtenGivesWay } from "./writtenInSight";

const rect = (left: number, right: number, top: number, bottom: number): StageRect => ({
  left,
  right,
  top,
  bottom,
});
/** A stage 1000 wide, 900 tall: the sheet over its foot, the tools a strip riding on its edge. */
const SHEET = rect(0, 1000, 600, 900);
const TOOLS = rect(400, 700, 540, 588);
const CORNER = 88;

// witness: apps/web/src/components/zerops/designs/canvas/writtenInSight.ts |     (cover) => line.right > cover.left - WRITTEN_CLEAR && line.left < cover.right + WRITTEN_CLEAR, →     () => true,
it("CNV-WRITTENCOVERED: A text opened to be written in moves the view only where the sheet or the tools, each by its own rectangle, really cover its line, and then by the least that brings it clear of all that stands across from it, never over the corner bar; breaks: a text put in beside the tools, which cover nothing of it, glides the view up and the next press lands on the empty ground", () => {
  const cases: ReadonlyArray<readonly [string, StageRect, ReadonlyArray<StageRect>, number]> = [
    // what, the line written, what may cover it, how far the view moves
    ["high on the page", rect(100, 200, 300, 320), [SHEET, TOOLS], 0],
    ["beside the tools, at their height", rect(100, 200, 550, 570), [SHEET, TOOLS], 0],
    ["under the tools", rect(450, 550, 550, 570), [SHEET, TOOLS], -38],
    ["within the room kept above the sheet", rect(100, 200, 580, 595), [SHEET, TOOLS], -3],
    ["under the sheet, beside the tools", rect(100, 200, 700, 720), [SHEET, TOOLS], -128],
    ["under the sheet, across from the tools", rect(450, 550, 700, 720), [SHEET, TOOLS], -188],
    [
      "too tall to clear: its top stays under the corner bar",
      rect(450, 550, 100, 700),
      [SHEET, TOOLS],
      -12,
    ],
    ["nothing over the foot", rect(450, 550, 700, 720), [], 0],
  ];
  for (const [what, line, covers, moves] of cases)
    expect([what, writtenGivesWay(line, covers, CORNER)]).toEqual([what, moves]);
});
