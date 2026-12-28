import { expect, it } from "vite-plus/test";

import { choiceOnCanvas, viewToSee } from "./undoSight";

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

// witness: apps/web/src/components/zerops/designs/canvas/undoSight.ts |     if (canvas.screens.includes(file)) continue; →     continue;
it("CNV-UNDO-ONCANVAS: An undo or a redo chooses again only on the canvas: what it chooses in a closed component's card opens that card, as Go to component opens it, and on another canvas page shows that page; on no canvas page or on two it chooses nothing; breaks: after a card's edit is undone from the page, Backspace takes the words out of every use, unseen", () => {
  const card = "parts/product-card.html";
  const pages = [
    { name: "One", screens: ["prices.html"] },
    { name: "Two", screens: ["prices-phone.html"] },
  ];
  const shown = { screens: ["prices.html"], pages };
  expect(choiceOnCanvas(["prices.html"], shown)).toEqual({ page: null, cards: [] });
  expect(choiceOnCanvas([card], shown)).toEqual({ page: null, cards: [card] });
  expect(choiceOnCanvas([card], { ...shown, screens: ["prices.html", card] })).toEqual({
    page: null,
    cards: [],
  });
  expect(choiceOnCanvas(["prices-phone.html", card], shown)).toEqual({
    page: "Two",
    cards: [card],
  });
  // Not on the page shown, the first page holds what no page names.
  expect(choiceOnCanvas(["book.html"], { screens: ["prices-phone.html"], pages })).toEqual({
    page: "One",
    cards: [],
  });
  expect(choiceOnCanvas(["book.html"], { screens: [], pages: [] })).toBeNull();
  expect(
    choiceOnCanvas(["book.html", "prices-phone.html"], {
      screens: ["prices.html"],
      pages: [{ name: "One", screens: ["book.html"] }, ...pages],
    }),
  ).toBeNull();
});
