/**
 * How long a revealed secret stays shown (`AskSecret.tsx`), read off the page's one second clock.
 */

/** Whole seconds left of `seconds` since the secret was shown at `shownAtMs`; never below 0. */
export function secretSecondsLeft(seconds: number, shownAtMs: number, nowMs: number): number {
  return Math.max(0, seconds - Math.floor((nowMs - shownAtMs) / 1000));
}
