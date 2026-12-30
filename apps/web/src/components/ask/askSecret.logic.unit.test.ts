import { expect, it } from "vite-plus/test";

import { secretSecondsLeft, watchSecret } from "./askSecret.logic";

// witness: apps/web/src/components/ask/askSecret.logic.ts | return active; → return canShowSecret(page);
it("AK-ABANDONED: Leaving the window or closing the card cancels a pending reveal even if focus returns before the answer", async () => {
  for (const [event, accepted] of [
    ["stay", true],
    ["blur", false],
    ["hidden", false],
    ["unmount", false],
  ] as const) {
    const browser = new EventTarget();
    let focused = true;
    const page = Object.assign(new EventTarget(), {
      visibilityState: "visible" as DocumentVisibilityState,
      hasFocus: () => focused,
    });
    const request = watchSecret(browser, page, () => {});
    const answer = Promise.resolve().then(request.check);
    if (event === "blur") {
      focused = false;
      browser.dispatchEvent(new Event("blur"));
      focused = true;
    } else if (event === "hidden") {
      page.visibilityState = "hidden";
      page.dispatchEvent(new Event("visibilitychange"));
      page.visibilityState = "visible";
    } else if (event === "unmount") {
      request.stop();
    }
    expect(await answer, event).toBe(accepted);
    request.stop();
  }
});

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
