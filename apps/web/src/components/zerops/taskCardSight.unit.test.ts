import { expect, it } from "vite-plus/test";

import { taskBarCard } from "./taskCardSight.ts";

// witness: apps/web/src/components/zerops/taskCardSight.ts | if (card.bottom <= view.top && (above === null || card.top > above.top)) above = card; → if (above === null || card.top > above.top) above = card;
it("MN+11: The bar over a conversation names no task while any task card is in view, even in part; otherwise the task of the nearest card above the view, and none where no card stands above it, never a card below the view; breaks: the bar at the conversation's top names a task whose card is further down, or a later task names the stretch of an earlier one", () => {
  // Two tasks' cards: "dark" at 0–200, "delete" at 2000–2200, the view 800 px tall.
  const cards = [
    { key: "dark", top: 0, bottom: 200 },
    { key: "delete", top: 2000, bottom: 2200 },
  ];
  const at = (top: number) => taskBarCard(cards, { top, bottom: top + 800 });
  expect({
    top: at(0),
    dark: at(600),
    between: at(1100),
    deleteInPart: at(1300),
    delete: at(2400),
    none: taskBarCard([], { top: 500, bottom: 1300 }),
  }).toEqual({
    top: null,
    dark: "dark",
    between: "dark",
    deleteInPart: null,
    delete: "delete",
    none: null,
  });
});
