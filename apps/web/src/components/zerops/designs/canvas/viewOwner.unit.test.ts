import { expect, it } from "vite-plus/test";

import {
  keptViewOpens,
  RECOGNISED_ZOOM,
  viewCause,
  viewMove,
  type ViewCause,
  type ViewOwner,
} from "./viewOwner";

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
    const aims = aim === null ? [] : [aim];
    expect({ owner, cause, aim, to: viewMove({ owner, cause, aims, now }) }).toEqual({
      owner,
      cause,
      aim,
      to: moves ? aim : null,
    });
  }
});

// witness: apps/web/src/components/zerops/designs/canvas/viewOwner.ts | ? aims.find((one) => one.zoom <= now.zoom + 0.001 && one.zoom >= RECOGNISED_ZOOM) → ? aims.slice(0, 1).find((one) => one.zoom <= now.zoom + 0.001 && one.zoom >= RECOGNISED_ZOOM)
it("CNV-DRAWNINSIGHT: While anybody draws, the canvas's view widens to hold what is in sight with what was drawn, else what was drawn alone, else the pages being drawn now, the first of them pages are still recognised at; breaks: a page being drawn stands cut off at the canvas's edge the whole time because the pages beside it would not fit as well", () => {
  const seenAndDrawn = { x: 0, y: 0, zoom: RECOGNISED_ZOOM - 0.02 };
  const drawn = { x: 40, y: 0, zoom: RECOGNISED_ZOOM + 0.01 };
  const drawingNow = { x: 90, y: 0, zoom: 0.2 };
  expect(viewMove({ owner: "canvas", cause: "drawing", aims: [seenAndDrawn, drawn], now })).toBe(
    drawn,
  );
  expect(
    viewMove({ owner: "canvas", cause: "drawing", aims: [seenAndDrawn, speck, drawingNow], now }),
  ).toBe(drawingNow);
  expect(viewMove({ owner: "canvas", cause: "drawing", aims: [wider, drawn], now })).toBe(wider);
  expect(viewMove({ owner: "canvas", cause: "drawing", aims: [seenAndDrawn, speck], now })).toBe(
    null,
  );
  expect(viewMove({ owner: "person", cause: "drawing", aims: [drawn], now })).toBe(null);
});

// witness: apps/web/src/components/zerops/designs/canvas/viewOwner.ts | if (input.drawing) return "drawing"; → if (input.drawing && !input.made) return "drawing";
it("CNV-ENDWAITS: The canvas's view goes to a turn's new pages only once nobody draws: while another Mate's hands are still at work it goes on following the drawing; breaks: one Mate's turn ends and the view flies close to its page while another Mate draws two pages out of sight", () => {
  const base = { opened: true, settled: false, newRoom: false, drawing: false, made: false };
  expect(viewCause({ ...base, made: true })).toBe("turnEnd");
  expect(viewCause({ ...base, made: true, drawing: true })).toBe("drawing");
  expect(viewCause(base)).toBe(null);
  expect(viewCause({ ...base, opened: false, drawing: true })).toBe("firstPages");
  expect(viewCause({ ...base, newRoom: true, drawing: true })).toBe("room");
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

// witness: apps/web/src/components/zerops/designs/canvas/viewOwner.ts | if (input.settled) return null; → if (input.settled && !input.drawing) return null;
it("CNV-VIEWMINE: Once the design's opening settled, nothing anybody else does moves the person's view: another Mate drawing, its turn's new pages, a page moved or grown by another person leave it where it stands; only its first pages open an empty design and a new room is fitted; breaks: a colleague's agent draws a page and the view the person had left untouched slides away to it", () => {
  const settled = { opened: true, settled: true, newRoom: false, drawing: false, made: false };
  expect(viewCause({ ...settled, drawing: true })).toBe(null);
  expect(viewCause({ ...settled, made: true })).toBe(null);
  expect(viewCause(settled)).toBe(null);
  expect(viewCause({ ...settled, newRoom: true, drawing: true })).toBe("room");
  expect(viewCause({ ...settled, opened: false })).toBe("firstPages");
});
