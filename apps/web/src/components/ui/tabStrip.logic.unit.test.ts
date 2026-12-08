import { expect, it } from "vite-plus/test";

import { tabsIntoMenu } from "./tabStrip.logic.ts";

// witness: apps/web/src/components/ui/tabStrip.logic.ts | if (tab === undefined || tab.id === activeId) continue; → if (tab === undefined) continue;
it("UI+1: A tab strip that folds into its ⋯ menu moves its last tabs there, never the open one, until the rest fit beside the press, and moves none while every tab fits; breaks: on a phone the strip cuts a tab's name or folds away the open tab", () => {
  const tabs = [
    { id: "overview", width: 80 },
    { id: "places", width: 64 },
    { id: "mates", width: 58 },
    { id: "access", width: 62 },
    { id: "code", width: 50 },
    { id: "general", width: 68 },
  ];
  const more = 32;

  expect(tabsIntoMenu({ tabs, activeId: "overview", room: 410, more })).toEqual([]);
  expect(tabsIntoMenu({ tabs, activeId: "overview", room: 360, more })).toEqual([
    "code",
    "general",
  ]);
  expect(tabsIntoMenu({ tabs, activeId: "general", room: 360, more })).toEqual(["access", "code"]);
});
