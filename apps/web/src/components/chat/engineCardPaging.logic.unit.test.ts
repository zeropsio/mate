import { expect, it } from "vite-plus/test";
import { pageToward } from "./engineCardPaging.logic";

// witness: apps/web/src/components/chat/engineCardPaging.logic.ts |   if (paging.since !== null && when < Date.parse(paging.since)) return "earlier"; →   if (paging.since !== null && when < Date.parse(paging.since)) return "later";
it("CS-SEEK-PAGE: A closed card's line for a message past the pages its card holds reads earlier pages for one before them and later ones for one after, and none once held or for a card read whole; breaks: pressing a message beyond the first page opens the work with no bubble to bring into view", () => {
  const paging = { since: "2026-12-18T20:10:00.000Z", through: "2026-12-18T20:20:00.000Z" };
  expect(pageToward(paging, "2026-12-18T20:05:00.000Z")).toBe("earlier");
  expect(pageToward(paging, "2026-12-18T20:25:00.000Z")).toBe("later");
  expect(pageToward(paging, "2026-12-18T20:15:00.000Z")).toBeNull();
  expect(pageToward({ since: null, through: null }, "2026-12-18T20:05:00.000Z")).toBeNull();
  expect(pageToward(null, "2026-12-18T20:05:00.000Z")).toBeNull();
});
