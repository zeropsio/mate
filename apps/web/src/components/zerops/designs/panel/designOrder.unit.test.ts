import { expect, it } from "vite-plus/test";

import { designsLastOpenedFirst } from "./designOrder";

// witness: apps/web/src/components/zerops/designs/panel/designOrder.ts | Math.max(time(openedAt(design.path)), time(design.changedAt)); → time(design.changedAt);
it("DP-LASTOPENED: The way in lists designs by whichever came last of this person having one open and its newest change: the one just left and the one somebody just made stand first; breaks: the design just left stands last of eight, by the alphabet or by its age", () => {
  const opened: Record<string, string> = {
    "design/bakery": "2026-12-24T09:40:00.000Z",
    "design/cakes": "2026-12-24T09:55:00.000Z",
  };
  const order = designsLastOpenedFirst(
    [
      { path: "design/apple", changedAt: "2026-12-24T08:00:00.000Z" },
      { path: "design/bakery", changedAt: "2026-12-20T08:00:00.000Z" },
      { path: "design/cakes", changedAt: "2026-12-01T08:00:00.000Z" },
      { path: "design/dough", changedAt: "2026-12-24T09:58:00.000Z" },
      { path: "design/eggs", changedAt: null },
    ],
    (path) => opened[path],
  );
  expect(order.map((design) => design.path)).toEqual([
    "design/dough",
    "design/cakes",
    "design/bakery",
    "design/apple",
    "design/eggs",
  ]);
});
