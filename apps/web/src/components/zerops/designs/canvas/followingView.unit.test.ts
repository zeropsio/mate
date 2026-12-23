import { expect, it } from "vite-plus/test";

import { followingView } from "./followingView";

const now = { x: 0, y: 0, zoom: 0.25 };
const fit = { x: 120, y: 80, zoom: 0.18 };
const hold = { x: 60, y: 40, zoom: 0.25 };

// witness: apps/web/src/components/zerops/designs/canvas/followingView.ts | const next = !opened → const next = false
it("CNV-FIRSTPAGES: A design shown empty is opened by its first pages, fitted as an opening fits them; opened, the view moves by itself only while a turn draws, and then only ever out, or for a new room; breaks: a new design's first pages stand at 25 % under the corner bars", () => {
  const opening = { opened: false, drawing: true, newRoom: false, fit, hold: null, now };
  expect(followingView(opening)).toEqual(fit);
  expect(followingView({ ...opening, drawing: false })).toEqual(fit);
  // Opened: nobody draws, nothing moves; a new room fits again.
  const opened = { ...opening, opened: true, drawing: false };
  expect(followingView(opened)).toBeNull();
  expect(followingView({ ...opened, newRoom: true })).toEqual(fit);
  // A turn draws: out to the fit where it is wider, else held at the zoom; held already, it stays.
  const drawing = { ...opened, drawing: true, hold };
  expect(followingView(drawing)).toEqual(fit);
  expect(followingView({ ...drawing, fit: { ...fit, zoom: 0.4 } })).toEqual(hold);
  expect(followingView({ ...drawing, hold: null })).toBeNull();
  expect(followingView({ ...opening, fit: now })).toBeNull();
});
