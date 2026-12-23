import { expect, it } from "vite-plus/test";

import { designsLastOpenedFirst } from "./designOrder";

// witness: apps/web/src/components/zerops/designs/panel/designOrder.ts | time(openedAt(b.path)) - time(openedAt(a.path)) || time(b.changedAt) - time(a.changedAt), → time(b.changedAt) - time(a.changedAt),
it("DP-LASTOPENED: The way in lists the design this person had open last first, then the others by their newest change; breaks: the design just left stands last of eight, by the alphabet or by its age", () => {
  const opened: Record<string, string> = {
    "design/bakery": "2026-12-24T09:40:00.000Z",
    "design/cakes": "2026-12-24T09:55:00.000Z",
  };
  const order = designsLastOpenedFirst(
    [
      { path: "design/apple", changedAt: "2026-12-24T08:00:00.000Z" },
      { path: "design/bakery", changedAt: "2026-12-20T08:00:00.000Z" },
      { path: "design/cakes", changedAt: "2026-12-01T08:00:00.000Z" },
      { path: "design/dough", changedAt: "2026-12-24T09:00:00.000Z" },
      { path: "design/eggs", changedAt: null },
    ],
    (path) => opened[path],
  );
  expect(order.map((design) => design.path)).toEqual([
    "design/cakes",
    "design/bakery",
    "design/dough",
    "design/apple",
    "design/eggs",
  ]);
});
