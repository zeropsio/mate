import { expect, it } from "vite-plus/test";

import { changedElements, viewToSee } from "./undoSight";

// witness: apps/web/src/components/zerops/designs/canvas/undoSight.ts |   if (right > room.left && left < room.right && bottom > room.top && top < room.bottom) return null; →   if (false) return null;
it("CNV-UNDO-SEEN: What an edit or an undo changes is seen without the view jumping: any of it in sight moves nothing, one out of sight comes in by the shortest move, whole where it fits, filling the room where it does not, and the zoom never changes; breaks: an undo on a phone makes the page half as big, or the view slides for a step already in sight", () => {
  const page = `<!doctype html><title>Home</title><body><header class="p-4"><h1>Hello</h1></header><main><p>One</p><p>Two</p></main></body>`;
  const after = page.replace("<p>Two</p>", '<p class="text-xl">Two</p>');
  const changed = changedElements(page, after);
  expect(changed).toHaveLength(1);

  const room = { left: 0, top: 0, right: 1000, bottom: 800 };
  const view = { x: 0, y: 0, zoom: 0.5 };
  // In view, or partly: nothing moves.
  expect(viewToSee(view, room, { x: 100, y: 100, width: 200, height: 100 })).toBeNull();
  expect(viewToSee(view, room, { x: 1900, y: 100, width: 400, height: 100 })).toBeNull();
  // Out to the right: the view comes just far enough, at its zoom.
  expect(viewToSee(view, room, { x: 2400, y: 100, width: 200, height: 100 })).toEqual({
    x: -300,
    y: 0,
    zoom: 0.5,
  });
  // Too big for the room and out of sight: it fills the room from its nearer side, same zoom.
  expect(viewToSee(view, room, { x: 2400, y: 0, width: 4000, height: 100 })).toEqual({
    x: -1200,
    y: 0,
    zoom: 0.5,
  });
});
