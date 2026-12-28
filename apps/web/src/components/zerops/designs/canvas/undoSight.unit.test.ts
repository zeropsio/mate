import { expect, it } from "vite-plus/test";

import { cardsToOpen, viewToSee } from "./undoSight";

// witness: apps/web/src/components/zerops/designs/canvas/undoSight.ts |   if (right > room.left && left < room.right && bottom > room.top && top < room.bottom) return null; →   if (false) return null;
it("CNV-UNDO-SEEN: What an edit or an undo changes is seen without the view jumping: any of it in sight moves nothing, one out of sight comes in by the shortest move, whole where it fits, filling the room where it does not, and the zoom never changes; breaks: an undo on a phone makes the page half as big, or the view slides for a step already in sight", () => {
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

// witness: apps/web/src/components/zerops/designs/canvas/undoSight.ts |   return files.filter((file) => designFileKind(file) === "part" && !openParts.includes(file)); →   return [];
it("CNV-UNDO-CARD: An undo or a redo chooses again only what the canvas draws: what it chooses in a component's card that is closed opens that card, as Go to component opens it; breaks: after a card's edit is undone from the page, Backspace takes the words out of every use, unseen", () => {
  const card = "parts/product-card.html";
  expect(cardsToOpen([card], [])).toEqual([card]);
  expect(cardsToOpen([card], [card])).toEqual([]);
  expect(cardsToOpen(["prices.html", card], [])).toEqual([card]);
  expect(cardsToOpen(["prices.html"], [])).toEqual([]);
});
