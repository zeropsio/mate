import type { CallClock } from "./callClock";

/** Lets every promise already settled run its course. */
async function settled() {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
}

/** A clock a test moves by hand: `pass` does what falls due on the way, in its order. */
export function handClock() {
  let now = 1_000_000;
  let due: ReadonlyArray<{ readonly at: number; readonly then: () => void }> = [];
  const clock: CallClock = {
    now: () => now,
    after: (ms, then) => {
      const entry = { at: now + ms, then };
      due = [...due, entry];
      return () => {
        due = due.filter((other) => other !== entry);
      };
    },
  };
  const pass = async (ms = 0) => {
    const until = now + ms;
    await settled();
    for (;;) {
      const [next] = due.filter(({ at }) => at <= until).toSorted((a, b) => a.at - b.at);
      if (next === undefined) break;
      now = Math.max(now, next.at);
      due = due.filter((entry) => entry !== next);
      next.then();
      await settled();
    }
    now = until;
  };
  return { clock, pass };
}
