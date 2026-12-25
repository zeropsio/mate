import { expect, it } from "vite-plus/test";

import { againWhileShown } from "./againWhileShown";

// witness: apps/web/src/zerops/againWhileShown.ts | if (++seconds >= AGAIN_AFTER_SECONDS) ask(); → seconds++;
it("CDS-FOLLOW-AGAIN: A rule another person changes shows on a screen that already stands open: it is read again every 15 seconds, at once when the tab is shown again, and never while the tab is hidden or after the screen went; breaks: two people read two different rules for one project until one of them reloads.", () => {
  let shown = true;
  const hearing = { shown: new Set<() => void>(), second: new Set<(nowMs: number) => void>() };
  let asked = 0;
  const stop = againWhileShown(() => void asked++, {
    isShown: () => shown,
    subscribeShown: (hear) => {
      hearing.shown.add(hear);
      return () => void hearing.shown.delete(hear);
    },
    subscribeSecond: (hear) => {
      hearing.second.add(hear);
      return () => void hearing.second.delete(hear);
    },
  });
  const turn = (to: boolean) => {
    shown = to;
    for (const hear of hearing.shown) hear();
  };
  const pass = (seconds: number) => {
    for (let second = 0; second < seconds; second++)
      for (const hear of hearing.second) hear(second);
  };
  pass(14);
  expect(asked).toBe(0);
  pass(16);
  expect(asked).toBe(2);
  turn(false);
  pass(45);
  expect(asked).toBe(2);
  turn(true);
  expect(asked).toBe(3);
  stop();
  turn(true);
  pass(30);
  expect(asked).toBe(3);
});
