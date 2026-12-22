/** The time a call's rules run on: the browser's, or a test's own. */
export interface CallClock {
  readonly now: () => number;
  /** Does `then` once `ms` have passed; the function it answers with takes that back. */
  readonly after: (ms: number, then: () => void) => () => void;
}

export const BROWSER_CLOCK: CallClock = {
  now: () => Date.now(),
  after: (ms, then) => {
    const timer = setTimeout(then, ms);
    return () => clearTimeout(timer);
  },
};

export const pauseOn =
  ({ after }: CallClock) =>
  (ms: number) =>
    new Promise<void>((resolve) => {
      after(ms, resolve);
    });
