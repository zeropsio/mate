import { expect, it } from "vite-plus/test";

import { MOTION_KEY, pageMotion, type MotionControl } from "./motion.ts";

/** A page's window as far as `pageMotion` reaches it: its timers and frames run as the case says. */
function page() {
  let time = 0;
  let next = 0;
  const timers = new Map<number, { at: number; every?: number; run: () => void }>();
  const frames = new Map<number, (now: number) => void>();
  const window = {
    setTimeout: (run: () => void, ms = 0) => {
      timers.set((next += 1), { at: time + ms, run });
      return next;
    },
    clearTimeout: (id: number) => void timers.delete(id),
    setInterval: (run: () => void, ms = 0) => {
      timers.set((next += 1), { at: time + ms, every: Math.max(1, ms), run });
      return next;
    },
    requestAnimationFrame: (run: (now: number) => void) => {
      frames.set((next += 1), run);
      return next;
    },
    cancelAnimationFrame: (id: number) => void frames.delete(id),
    clearInterval: (id: number) => void timers.delete(id),
    performance: { now: () => time },
    Date: { now: () => 1_000_000 + time },
  };
  /** `ms` pass: every timer due runs, in its order. */
  const pass = (ms: number) => {
    const until = time + ms;
    for (;;) {
      const due = [...timers]
        .filter(([, timer]) => timer.at <= until)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (due === undefined) break;
      const [id, timer] = due;
      time = timer.at;
      if (timer.every === undefined) timers.delete(id);
      else timer.at += timer.every;
      timer.run();
    }
    time = until;
  };
  /** One animation frame of the browser's. */
  const frame = () => {
    const runs = [...frames.values()];
    frames.clear();
    for (const run of runs) run(time);
  };
  return { window, pass, frame };
}

// witness: packages/shared/src/design/motion.ts | const pageNow = () => (stands() ? standsSince : native.now()) - stoodFor; → const pageNow = () => native.now() - stoodFor;
it("DSG-PAGEHELD: A page held stands where it is: its timers keep the time they had left, its frames and its clock wait, and let go it goes on from where it stood, the time held never passed for it; breaks: a slider pointed at jumps a slide at once, or one let go after a minute jumps a minute ahead", () => {
  const { window, pass, frame } = page();
  pageMotion(window, MOTION_KEY);
  const control = (window as unknown as Record<symbol, MotionControl>)[Symbol.for(MOTION_KEY)]!;
  // The page's own calls, through the window the prelude holds, as its scripts make them.
  const { setInterval: every, performance: clock } = window;
  const ticks: number[] = [];
  const drawn: number[] = [];
  every(() => ticks.push(clock.now()), 100);
  pass(150);
  control.hold();
  window.requestAnimationFrame((now) => drawn.push(now));

  pass(1000);
  frame();
  expect(ticks).toEqual([100]);
  expect(drawn).toEqual([]);
  expect(clock.now()).toBe(150);

  control.release();
  frame();
  expect(ticks).toEqual([100]);
  expect(drawn).toEqual([150]);

  pass(150);
  expect(ticks).toEqual([100, 200, 300]);
  expect(clock.now()).toBe(300);
});

// witness: packages/shared/src/design/motion.ts | const mayRun = (admitted: boolean) => !held || (admitted && admitting); → const mayRun = (admitted: boolean) => !held;
it("DSG-PAGERUNSIN: A held page's change runs in: what the change starts runs and the page's clock passes while it does, what the page started before stays held; breaks: a count an agent's write starts stands at nothing in the page's picture, or a held slider runs again at every write", () => {
  const { window, pass } = page();
  pageMotion(window, MOTION_KEY);
  const control = (window as unknown as Record<symbol, MotionControl>)[Symbol.for(MOTION_KEY)]!;
  const { setInterval: every, setTimeout: after, performance: clock } = window;
  const slides: number[] = [];
  every(() => slides.push(clock.now()), 100);
  pass(250);
  control.hold();

  control.admit();
  const shown: number[] = [];
  after(() => {
    shown.push(clock.now());
    after(() => shown.push(clock.now()), 100);
  }, 100);
  pass(300);
  control.close();
  pass(500);

  expect(shown).toEqual([350, 450]);
  expect(slides).toEqual([100, 200]);
});
