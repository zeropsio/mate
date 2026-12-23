import { expect, it } from "vite-plus/test";

import { watchNear } from "./nearRows";

/** A list 600 px tall whose rows stand 72 px apart, `scrolled` px down; `laid` false: a closed sheet. */
function listOf(count: number, laid = true) {
  let scrolled = 0;
  const events = new EventTarget();
  const scroller = Object.assign(events, {
    getBoundingClientRect: () => ({ top: 0, bottom: 600, height: 600 }),
  });
  const rows = Array.from({ length: count }, (_, index) => ({
    closest: () => scroller,
    getBoundingClientRect: () => {
      const top = laid ? index * 72 - scrolled : 0;
      return { top, bottom: top + (laid ? 66 : 0), height: laid ? 66 : 0 };
    },
  }));
  const built = new Set<number>();
  const stops = rows.map((row, index) => watchNear(row as never, () => built.add(index)));
  const scrollTo = (index: number) => {
    scrolled = index * 72;
    events.dispatchEvent(new Event("scroll"));
  };
  return { scrollTo, built, stop: () => stops.forEach((stop) => stop()) };
}

// witness: apps/web/src/lib/nearRows.ts | top < view.bottom + BEYOND_PX → top < view.bottom + BEYOND_PX * 100
it("WL-NEARROWS: The menu's rows in and near its view are built at once and the rest wait; breaks: every Mate of a large organisation is drawn before the first screen", () => {
  const { built, stop } = listOf(70);
  expect([...built]).toEqual(Array.from({ length: 14 }, (_, index) => index));
  stop();
});

// witness: apps/web/src/lib/nearRows.ts | scroller?.addEventListener("scroll", look, { passive: true }); → void look;
it("WL-NEARJUMP: A jump of the menu builds the rows it lands on within its own scroll, and none it passed over; breaks: a frame shows rows not yet built", () => {
  const { scrollTo, built, stop } = listOf(70);
  scrollTo(60);
  expect(built.has(60)).toBe(true);
  expect(built.has(30)).toBe(false);
  stop();
});

// witness: apps/web/src/lib/nearRows.ts | return before < UNLAID_ROWS; → return before < UNLAID_ROWS * 100;
it("WL-NEARCLOSED: A list not laid out, a phone's closed menu, builds its first screen of rows alone; breaks: the closed menu draws the whole organisation", () => {
  const { built, stop } = listOf(70, false);
  expect(built.size).toBe(16);
  stop();
});
