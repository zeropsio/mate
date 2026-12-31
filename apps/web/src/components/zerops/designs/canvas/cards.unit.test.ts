import { expect, it } from "vite-plus/test";

import { canvasSheet } from "./cards";

// witness: apps/web/src/components/zerops/designs/canvas/cards.ts |   if (state.layersOpen && (state.front === "left" || !state.selected)) return "list"; →   if (state.layersOpen) return "list";
it("CNV-NAME-TURNS: On a canvas too narrow for a card, with Layers open and a thing chosen, the chosen thing's name beside Layers puts its properties in front and the sheet turns to them while Layers stays open behind its press in the bar; with nothing chosen Layers stands; breaks: the name beside Layers looks like a second tab and its press only folds the sheet", () => {
  const narrow = {
    roomForOne: false,
    open: true,
    historyShown: false,
    layersOpen: true,
    selected: true,
    inspector: true,
  };
  expect(canvasSheet({ ...narrow, front: "left" })).toBe("list");
  // The name's press: the properties' side in front.
  expect(canvasSheet({ ...narrow, front: "right" })).toBe("inspector");
  expect(canvasSheet({ ...narrow, front: "right", selected: false })).toBe("list");
  expect(canvasSheet({ ...narrow, front: "right", roomForOne: true })).toBeNull();
});
