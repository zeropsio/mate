import { expect, it } from "vite-plus/test";

import { keptViewOpens, viewMove, type ViewCause, type ViewOwner } from "./viewOwner";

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

// witness: apps/web/src/components/zerops/designs/canvas/viewOwner.ts | return stands ? view : "fit"; → return view;
it("CNV-KEPT-VIEW-OPENS: A view kept from before opens only where a page stands in the free room, a fifth of it or the whole page; else the design opens at its fit, as a fresh one; breaks: a design opened again shows empty ground and seems gone", () => {
  const room = { x: 0, y: 0, width: 1000, height: 800 };
  const page = { x: 0, y: 0, width: 1440, height: 2000 };
  const phone = { x: 1500, y: 0, width: 390, height: 844 };
  const cases: ReadonlyArray<
    readonly [string, { x: number; y: number; zoom: number }, ReadonlyArray<typeof page>, boolean]
  > = [
    // what, view, pages, opens
    ["inside a big page", { x: -200, y: -300, zoom: 0.5 }, [page], true],
    ["a phone page whole in the room", { x: -700, y: 100, zoom: 0.5 }, [phone], true],
    ["a sliver of a page at the edge", { x: 950, y: 0, zoom: 0.5 }, [page], false],
    ["ground beyond every page", { x: -5000, y: -5000, zoom: 1 }, [page, phone], false],
    ["no pages at all", { x: 0, y: 0, zoom: 1 }, [], false],
  ];
  for (const [what, view, pages, opens] of cases) {
    expect([what, keptViewOpens({ view, room, pages }) !== "fit"]).toEqual([what, opens]);
  }
});
