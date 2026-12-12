import { expect, it } from "vite-plus/test";

import { crewCardSheet } from "./crewOnCard.logic";

// witness: apps/web/src/components/ask/crewOnCard.logic.ts |   if (appId !== null && chapterTask !== null) →   if (appId !== null && chapterTask !== null && draft === null)
it("AK-CARDHEAD: A task's card's head opens, in a taken Board task's chapter, that task's sheet, Draft or none; elsewhere, once a Draft holds the work, that change's sheet; else the crew task's own sheet, which it also opens while the Mate's application is unread; breaks: the head of a crew task's card opens the Crew tab, or a chapter's card opens the change's sheet in place of its task's", () => {
  expect([
    crewCardSheet({ appId: "shop", chapterTask: "t-hours", draft: 12 }),
    crewCardSheet({ appId: "shop", chapterTask: null, draft: 12 }),
    crewCardSheet({ appId: "shop", chapterTask: null, draft: null }),
    crewCardSheet({ appId: null, chapterTask: "t-hours", draft: 12 }),
  ]).toEqual([
    { kind: "task", groupId: "shop", taskId: "t-hours" },
    { kind: "change", groupId: "shop", number: 12 },
    { kind: "crew" },
    { kind: "crew" },
  ]);
});
