import { expect, it } from "vite-plus/test";

import { changedElements, viewToSee } from "./undoSight";

// witness: apps/web/src/components/zerops/designs/canvas/undoSight.ts |     x: view.x + by(left, right, room.left, room.right), →     x: view.x,
it("CNV-UNDO-SEEN: What an undo changes is seen: a changed element in view moves nothing, one out of view brings the view just far enough at its zoom, one too big for it zooms out and never in; breaks: an undo takes back a step on a page out of sight and the person never sees what changed, or the view jumps for a step already in view", () => {
  const page = `<!doctype html><title>Home</title><body><header class="p-4"><h1>Hello</h1></header><main><p>One</p><p>Two</p></main></body>`;
  const after = page.replace("<p>Two</p>", '<p class="text-xl">Two</p>');
  const changed = changedElements(page, after);
  expect(changed).toHaveLength(1);

  const room = { left: 0, top: 0, right: 1000, bottom: 800 };
  const view = { x: 0, y: 0, zoom: 0.5 };
  // In view: nothing moves.
  expect(viewToSee(view, room, { x: 100, y: 100, width: 200, height: 100 })).toBeNull();
  // Out to the right: the view comes just far enough, at its zoom.
  expect(viewToSee(view, room, { x: 2400, y: 100, width: 200, height: 100 })).toEqual({
    x: -300,
    y: 0,
    zoom: 0.5,
  });
  // Too big for the room at this zoom: out until it fits.
  const wide = viewToSee(view, room, { x: 0, y: 0, width: 4000, height: 100 });
  expect(wide?.zoom).toBe(0.25);
  // Small and out of view at a low zoom: never zoomed in.
  expect(
    viewToSee({ x: 0, y: 0, zoom: 0.1 }, room, { x: 20000, y: 0, width: 10, height: 10 })?.zoom,
  ).toBe(0.1);
});
