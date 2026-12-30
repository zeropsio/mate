/**
 * A canvas's page stands still unless its host lets it move (`frame/runtime.ts`, the `sleep`
 * message), once it has run in: from its load it runs free until it has settled, and after a change
 * what the change starts runs in (`admit`); then what its own scripts do by themselves waits while
 * it is held. `pageMotion` runs first in
 * the page's head, before any script of the page's, and holds the page's timers and frames
 * (`setTimeout`, `setInterval`, `requestAnimationFrame`) and its clock (`performance.now`,
 * `Date.now`): a timer keeps the time it had left and a frame waits, and time held does not pass
 * for the page, so it goes on from where it stood, a script that measures time too. The
 * page's own runtimes take the browser's own timers and clock from `MOTION_KEY`'s control.
 *
 * Not held: a `new Date()` read without arguments, a worker's or a frame's own timers inside the
 * page, `setTimeout` given a string, and what the page's events (a load, a fetch's answer) start.
 *
 * `pageMotion` is sent as its own source text: it must reference nothing outside itself.
 */

/** The window's property holding the page's `MotionControl`. */
export const MOTION_KEY = "mate.motion";

export interface MotionControl {
  /** The browser's own timers and clock, for the page's runtimes, never held. */
  readonly native: {
    readonly setTimeout: (callback: () => void, ms?: number) => number;
    readonly clearTimeout: (id: number) => void;
    readonly requestAnimationFrame: (callback: (now: number) => void) => number;
    readonly cancelAnimationFrame: (id: number) => void;
    readonly now: () => number;
  };
  readonly held: () => boolean;
  /** How many of the page's own timers and frames have run: it moved by itself if this grew. */
  readonly ran: () => number;
  readonly hold: () => void;
  readonly release: () => void;
  /**
   * A change's run in while held: what the page starts from now on (a timer, a frame, and what
   * they start) runs, and its clock passes; what it started before stays held. Ended by `close`.
   */
  readonly admit: () => void;
  readonly close: () => void;
}

/** The page's window as far as `pageMotion` reaches it. */
export interface MotionPage {
  setTimeout(callback: unknown, ms?: number, ...args: unknown[]): number;
  clearTimeout(id: number): void;
  setInterval(callback: unknown, ms?: number, ...args: unknown[]): number;
  clearInterval(id: number): void;
  requestAnimationFrame(callback: (now: number) => void): number;
  cancelAnimationFrame(id: number): void;
  readonly performance: { now(): number };
  readonly Date: { now(): number };
}

export function pageMotion(page: MotionPage, key: string) {
  const native = {
    setTimeout: page.setTimeout.bind(page),
    clearTimeout: page.clearTimeout.bind(page),
    setInterval: page.setInterval.bind(page),
    requestAnimationFrame: page.requestAnimationFrame.bind(page),
    cancelAnimationFrame: page.cancelAnimationFrame.bind(page),
    now: page.performance.now.bind(page.performance),
    dateNow: page.Date.now.bind(page.Date),
  };
  /** Held by its runtime, once it has run in. */
  let held = false;
  /** A change's run in: what the page starts now (and what that starts) runs, held or not. */
  let admitting = false;
  /** Inside a callback started in a run in: what it starts runs too. */
  let inAdmitted = 0;
  /** The page's clock stands while it is held, outside a run in; time stood never passes for it. */
  const stands = () => held && !admitting;
  let standsSince = native.now();
  let stoodFor = 0;
  const pageNow = () => (stands() ? standsSince : native.now()) - stoodFor;
  /** Changes whether the page is held or runs in, its clock stopping or going on as it does. */
  const set = (change: () => void) => {
    const before = stands();
    change();
    const after = stands();
    if (before && !after) stoodFor += native.now() - standsSince;
    if (!before && after) standsSince = native.now();
  };
  let ran = 0;
  const admittedNow = () => admitting || inAdmitted > 0;
  /** Whether a callback may run now: the page runs, or the callback came of a run in under way. */
  const mayRun = (admitted: boolean) => !held || (admitted && admitting);
  const run = (callback: () => void, admitted: boolean) => {
    ran += 1;
    if (!admitted) return callback();
    inAdmitted += 1;
    try {
      callback();
    } finally {
      inAdmitted -= 1;
    }
  };
  type Callback = (...args: unknown[]) => void;
  /**
   * The page's timers, counted in its own time: held, each keeps the time it had left and waits
   * only that once let go, so a slider goes on from where it stood, never a step at once.
   */
  interface Timer {
    readonly callback: () => void;
    readonly every: number | null;
    readonly admitted: boolean;
    left: number;
    startedAt: number;
    native: number | null;
  }
  const timers = new Map<number, Timer>();
  /** The page's ids, apart from the browser's (a timer given words keeps the browser's own). */
  let nextId = 1_000_000_000;
  const start = (id: number, timer: Timer) => {
    if (timer.native !== null || !mayRun(timer.admitted)) return;
    timer.startedAt = pageNow();
    timer.native = native.setTimeout(() => {
      timer.native = null;
      if (timer.every === null) timers.delete(id);
      else timer.left = timer.every;
      // An interval goes on after an error of its own, as the browser's does.
      try {
        run(timer.callback, timer.admitted);
      } finally {
        if (timer.every !== null && timers.has(id)) start(id, timer);
      }
    }, timer.left);
  };
  const pause = (timer: Timer) => {
    if (timer.native === null) return;
    native.clearTimeout(timer.native);
    timer.native = null;
    timer.left = Math.max(0, timer.left - (pageNow() - timer.startedAt));
  };
  const add = (callback: unknown, ms: number | undefined, args: unknown[], every: boolean) => {
    if (typeof callback !== "function")
      return every ? native.setInterval(callback, ms) : native.setTimeout(callback, ms);
    const delay = Math.max(0, Number(ms) || 0);
    const timer: Timer = {
      callback: () => (callback as Callback)(...args),
      every: every ? Math.max(1, delay) : null,
      admitted: admittedNow(),
      left: delay,
      startedAt: 0,
      native: null,
    };
    const id = (nextId += 1);
    timers.set(id, timer);
    start(id, timer);
    return id;
  };
  page.setTimeout = (callback: unknown, ms?: number, ...args: unknown[]) =>
    add(callback, ms, args, false);
  page.setInterval = (callback: unknown, ms?: number, ...args: unknown[]) =>
    add(callback, ms, args, true);
  const clear = (id: number) => {
    const timer = timers.get(id);
    if (!timer) return native.clearTimeout(id);
    pause(timer);
    timers.delete(id);
  };
  page.clearTimeout = clear;
  page.clearInterval = clear;
  /** The page's frames: held, one asked for waits for the first frame after it is let go. */
  const frames = new Map<
    number,
    { readonly callback: (now: number) => void; readonly admitted: boolean; native: number | null }
  >();
  const ask = (id: number, frame: NonNullable<ReturnType<typeof frames.get>>) => {
    if (frame.native !== null || !mayRun(frame.admitted)) return;
    frame.native = native.requestAnimationFrame(() => {
      frame.native = null;
      if (!mayRun(frame.admitted)) return;
      frames.delete(id);
      run(() => frame.callback(pageNow()), frame.admitted);
    });
  };
  page.requestAnimationFrame = (callback: (now: number) => void) => {
    const id = (nextId += 1);
    const frame = { callback, admitted: admittedNow(), native: null };
    frames.set(id, frame);
    ask(id, frame);
    return id;
  };
  page.cancelAnimationFrame = (id: number) => {
    const frame = frames.get(id);
    if (!frame) return native.cancelAnimationFrame(id);
    if (frame.native !== null) native.cancelAnimationFrame(frame.native);
    frames.delete(id);
  };
  /** Each timer and frame goes on or stands as the page now may. */
  const settle = () => {
    for (const [id, timer] of timers) {
      if (mayRun(timer.admitted)) start(id, timer);
      else pause(timer);
    }
    for (const [id, frame] of frames) ask(id, frame);
  };
  page.performance.now = pageNow;
  page.Date.now = () => native.dateNow() - (native.now() - pageNow());
  const control: MotionControl = {
    native,
    held: () => held,
    ran: () => ran,
    hold: () => {
      set(() => (held = true));
      settle();
    },
    release: () => {
      set(() => {
        held = false;
        admitting = false;
      });
      settle();
    },
    admit: () => {
      set(() => (admitting = true));
      settle();
    },
    close: () => {
      set(() => (admitting = false));
      settle();
    },
  };
  Object.defineProperty(page, Symbol.for(key), { value: control });
}

/** The prelude's script: the page runs in from its load, and its runtime holds it then. */
export const pageMotionScript = (): string =>
  `(${pageMotion.toString()})(window, ${JSON.stringify(MOTION_KEY)});`;
