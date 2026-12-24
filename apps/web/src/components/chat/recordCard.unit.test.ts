import { expect, it } from "vite-plus/test";

import { assembleRecordCard } from "./timelineRows/record.logic";
import type { RecordItem } from "./timelineRows/row";

const at = (time: string) => `2026-12-24T${time}.000Z`;

const waited: RecordItem = {
  kind: "event",
  key: "waited:r/39",
  at: at("15:15:00"),
  event: { type: "waited", from: at("15:10:00"), to: at("15:15:00") },
};
const note: RecordItem = {
  kind: "event",
  key: "noted",
  at: at("15:16:00"),
  event: { type: "crew-report", text: "The crew is done." },
};

const card = (items: ReadonlyArray<RecordItem>) => {
  const { chatItems, hasWork } = assembleRecordCard({
    items,
    now: null,
    answering: false,
    outcome: null,
  });
  return { keys: chatItems.map(({ item }) => item.key), hasWork };
};

// witness: apps/web/src/components/chat/timelineRows/record.logic.ts |   const chatItems = drawn.every(({ item }) => waitedItem(item)) ? [] : drawn; →   const chatItems = drawn;
it("CS-WAIT-NOWORK: A card that only waited for the usage limit has no work to open, and one that did something keeps the wait among its lines; breaks: a run that broke off after the limit offered Show work and opened on the wait alone", () => {
  expect(card([waited])).toEqual({ keys: [], hasWork: false });
  expect(card([waited, note])).toEqual({ keys: ["waited:r/39", "noted"], hasWork: true });
});
