import { expect, it } from "vite-plus/test";

import { secretSecondsLeft } from "./askSecret.logic";

// witness: apps/web/src/components/ask/askSecret.logic.ts |   return Math.max(0, seconds - Math.floor((nowMs - shownAtMs) / 1000)); →   return Math.max(0, seconds - Math.ceil((nowMs - shownAtMs) / 1000));
it("AK-SECRETCLOCK: A revealed secret counts down whole seconds from the instant it was shown on the page's one clock, a second only once it has fully passed, and stops at 0; breaks: a part of a second counts as a whole one, so the secret hides a second early", () => {
  const shownAt = 1_000_000;
  expect([
    secretSecondsLeft(30, shownAt, shownAt),
    secretSecondsLeft(30, shownAt, shownAt + 400),
    secretSecondsLeft(30, shownAt, shownAt + 1000),
    secretSecondsLeft(30, shownAt, shownAt + 29_999),
    secretSecondsLeft(30, shownAt, shownAt + 45_000),
  ]).toEqual([30, 30, 29, 1, 0]);
});
