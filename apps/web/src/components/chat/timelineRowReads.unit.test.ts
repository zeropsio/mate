import { expect, it } from "vite-plus/test";
import { makeTimelineRowReads } from "./timelineRowReads";

const at = (top: number, bottom: number) => ({
  getBoundingClientRect: () => ({ top, bottom }) as DOMRect,
});
const view = at(0, 900);
const holds = (top: number, bottom: number, { part = false, atEnd = true } = {}) => {
  const reads = makeTimelineRowReads();
  const done = reads.hold(() => at(top, bottom), part);
  const held = reads.reading(view, atEnd);
  done();
  expect(reads.reading(view, atEnd)).toBe(false);
  return held;
};

// witness: apps/web/src/components/chat/timelineRowReads.ts | return from > seen.top && place.top < seen.bottom; → return true;
it("CS-READSINVIEW: Only what shows in the view keeps a conversation in its place out of sight while it reads: a row above the view or under it does not, nor, at the conversation's end, a picture the view's top edge cuts; breaks: a conversation already read stays hidden for a picture nobody sees", () => {
  expect({
    above: holds(-500, -20),
    under: holds(950, 1200),
    shown: holds(100, 400),
    cutRow: holds(-245, 33),
    cutPicture: holds(-245, 33, { part: true }),
    shownPicture: holds(100, 400, { part: true }),
    cutPictureAtALinePutBack: holds(-245, 33, { part: true, atEnd: false }),
  }).toEqual({
    above: false,
    under: false,
    shown: true,
    cutRow: true,
    cutPicture: false,
    shownPicture: true,
    cutPictureAtALinePutBack: true,
  });
});

// witness: apps/web/src/components/chat/timelineRowReads.ts | if (place === undefined) return true; → if (place === undefined) return false;
it("CS-READSUNPLACED: What reads outside any row, or in a row not drawn yet, keeps the conversation out of sight; breaks: the conversation shows before its foot is known", () => {
  const foot = makeTimelineRowReads();
  foot.hold();
  const undrawn = makeTimelineRowReads();
  undrawn.hold(() => null);
  expect([foot.reading(view, true), undrawn.reading(view, true)]).toEqual([true, true]);
});
