import { expect, it } from "vite-plus/test";

import { viewMove, type ViewCause, type ViewOwner } from "./viewOwner";

const now = { x: 0, y: 0, zoom: 0.3 };
const wider = { x: 120, y: 80, zoom: 0.2 };
const closer = { x: 40, y: 20, zoom: 0.5 };
const speck = { x: 300, y: 200, zoom: 0.08 };

// witness: apps/web/src/components/zerops/designs/canvas/viewOwner.ts | drawing: ["canvas"], → drawing: ["canvas", "person"],
it("CNV-VIEWOWNER: Only a view the person has not touched follows what others draw: it is opened by its first pages, only widens while a turn draws and never to specks, takes the turn's new pages in at its end and fits a new room; the person's fit is fitted again only as its pages first measure; a view the person set stays, whoever draws; breaks: a turn slides the view the person set off the page they look at", () => {
  const cases: ReadonlyArray<
    readonly [ViewOwner, ViewCause, { x: number; y: number; zoom: number } | null, boolean]
  > = [
    // owner, cause, aim, moves
    ["canvas", "firstPages", wider, true],
    ["canvas", "drawing", wider, true],
    ["canvas", "drawing", closer, false],
    ["canvas", "drawing", speck, false],
    ["canvas", "drawing", null, false],
    ["canvas", "turnEnd", closer, true],
    ["canvas", "room", wider, true],
    ["canvas", "measured", wider, false],
    ["canvas", "turnEnd", now, false],
    ["fit", "measured", wider, true],
    ["fit", "drawing", wider, false],
    ["fit", "turnEnd", closer, false],
    ["fit", "room", wider, false],
    ["person", "firstPages", wider, false],
    ["person", "drawing", wider, false],
    ["person", "turnEnd", closer, false],
    ["person", "room", wider, false],
    ["person", "measured", wider, false],
  ];
  for (const [owner, cause, aim, moves] of cases) {
    expect({ owner, cause, aim, to: viewMove({ owner, cause, aim, now }) }).toEqual({
      owner,
      cause,
      aim,
      to: moves ? aim : null,
    });
  }
});
