/**
 * The largest lateness of a timer meant to fire every `timerMs`, since the last take. A take
 * counts the gap still pending, so a stall in progress at the take reads in full; the next
 * firing counts from the take, so a stall can be undercounted by up to `timerMs`.
 */
export const makeLagTracker = (timerMs: number, startedAt: number) => {
  let previousAt = startedAt;
  let maxLagMs = 0;
  const tick = (now: number) => {
    maxLagMs = Math.max(maxLagMs, now - previousAt - timerMs);
    previousAt = now;
  };
  return {
    tick,
    take: (now: number) => {
      tick(now);
      const lagMs = maxLagMs;
      maxLagMs = 0;
      return lagMs;
    },
  };
};
