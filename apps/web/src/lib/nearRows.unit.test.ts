import { expect, it } from "vite-plus/test";

import { firstScreenStands } from "./firstScreen";
import { rowsAhead, watchNear } from "./nearRows";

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
  return { rows, scrollTo, built, stop: () => stops.forEach((stop) => stop()) };
}

// witness: apps/web/src/lib/nearRows.ts | return distance < BEYOND_PX; → return distance < BEYOND_PX * 100;
it("WL-NEARROWS: The menu's rows in and near its view are built at once and the rest wait; breaks: every Mate of a large organisation is drawn before the first screen", () => {
  const { built, stop } = listOf(70);
  expect([...built]).toEqual(Array.from({ length: 14 }, (_, index) => index));
  stop();
});

// witness: apps/web/src/lib/nearRows.ts | nextFrame(() => { → ((then: () => void) => then())(() => {
it("WL-NEARJUMP: A jump of the menu builds nothing inside its own scroll, the rows it lands on wait for the next frame; breaks: a scroll's own frame builds rows and drops frames", () => {
  const { scrollTo, built, stop } = listOf(70);
  scrollTo(60);
  expect(built.has(60)).toBe(false);
  stop();
});

// witness: apps/web/src/lib/nearRows.ts | return before < UNLAID_ROWS; → return before < UNLAID_ROWS * 100;
it("WL-NEARCLOSED: A list not laid out, a phone's closed menu, builds its first screen of rows alone; breaks: the closed menu draws the whole organisation", () => {
  const { built, stop } = listOf(70, false);
  expect(built.size).toBe(16);
  stop();
});

// witness: apps/web/src/lib/nearRows.ts | return waiting.sort((a, b) => a.distance - b.distance); → return waiting.sort((a, b) => b.distance - a.distance);
it("WL-NEARAHEAD: The rows not built yet are built ahead nearest to the view first, and a closed menu builds none ahead; breaks: a scroll down finds the next rows unbuilt while far ones were built", () => {
  const open = listOf(70);
  const closed = listOf(70, false);
  const ahead = rowsAhead().map(({ row }) => open.rows.indexOf(row as never));
  expect(ahead.slice(0, 3)).toEqual([14, 15, 16]);
  expect(ahead).not.toContain(-1);
  open.stop();
  closed.stop();
});

// witness: apps/web/src/lib/nearRows.ts |   pressing = true; →   pressing = false;
it("WL-NEARPRESS: A row the menu jumped to is not built under a press on it, only once that press is over; breaks: the row is swapped between the press and its release, and the click goes nowhere", () => {
  const person = new EventTarget();
  const tasks: Array<() => void> = [];
  const browser = {
    window: person,
    requestAnimationFrame: (task: () => void) => tasks.push(task),
    setTimeout: (task: () => void) => tasks.push(task),
  };
  const node = { setTimeout: globalThis.setTimeout };
  Object.assign(globalThis, browser);
  const rest = () => {
    for (let task = tasks.shift(); task !== undefined; task = tasks.shift()) task();
  };
  try {
    const { scrollTo, built, stop } = listOf(70);
    scrollTo(60);
    person.dispatchEvent(new Event("pointerdown"));
    rest();
    expect(built.has(60)).toBe(false);
    person.dispatchEvent(new Event("pointerup"));
    rest();
    expect(built.has(60)).toBe(true);
    stop();
  } finally {
    Object.assign(globalThis, node);
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "requestAnimationFrame");
  }
});

// witness: apps/web/src/lib/nearRows.ts | const QUIET_WAIT_MS = 3_000; → const QUIET_WAIT_MS = Infinity;
it("WL-NEARREST: Where no idle moment is ever long, the rows ahead are built in short ones and the page then rests; breaks: an open page on an iPhone asks for idle time every frame for good and drains the battery", () => {
  let clock = 0;
  const tasks: Array<() => void> = [];
  const clockOf = Object.getOwnPropertyDescriptor(globalThis, "performance")!;
  Object.defineProperty(globalThis, "performance", {
    configurable: true,
    value: { now: () => clock },
  });
  Object.assign(globalThis, {
    window: new EventTarget(),
    // Safari on iOS 27 grants idle time only up to the next frame.
    requestIdleCallback: (then: (deadline: { timeRemaining: () => number }) => void) =>
      tasks.push(() => then({ timeRemaining: () => 8 })),
  });
  try {
    const { built, stop } = listOf(70);
    firstScreenStands();
    for (let frame = 0; frame < 1000; frame += 1) {
      clock += 16;
      tasks.shift()?.();
    }
    expect(built.size).toBe(70);
    expect(tasks).toHaveLength(0);
    stop();
  } finally {
    Object.defineProperty(globalThis, "performance", clockOf);
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "requestIdleCallback");
  }
});
