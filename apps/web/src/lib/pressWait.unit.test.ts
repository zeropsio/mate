import { expect, it } from "vite-plus/test";

import { PRESS_WAIT_SHOWN_MS, pressUnderWay, pressWaits, waitOfPress } from "./pressWait";

/** Every step a settled promise still owes has run. */
const settled = async () => {
  for (let step = 0; step < 10; step += 1) await Promise.resolve();
};

/** A button as the kit draws it: what it showed, and its clock moved by hand. */
const button = () => {
  const shown: boolean[] = [];
  const timers = new Map<() => void, number>();
  let now = 0;
  const hears = pressWaits(
    (waits) => shown.push(waits),
    (ms, run) => {
      timers.set(run, now + ms);
      return () => {
        timers.delete(run);
      };
    },
  );
  const pass = (ms: number) => {
    now += ms;
    for (const [run, at] of timers) if (at <= now) run();
  };
  return { shown, pass, press: (run: () => void) => pressUnderWay(hears, run) };
};

// witness: apps/web/src/lib/pressWait.ts | after(PRESS_WAIT_SHOWN_MS, () => show(true)) → after(0, () => show(true))
it("CDS-PRESS-WAIT-SHOWN: A button whose press waits shows it once the wait is longer than a blink, until its answer; a quick answer shows nothing, and no other button does; breaks: Continue flickers on every press", async () => {
  const pressed = button();
  const other = button();
  const answer = Promise.withResolvers<string>();
  pressed.press(() => waitOfPress(answer.promise));
  other.press(() => undefined);
  // Outside a press there is no button to say it.
  waitOfPress(answer.promise);
  pressed.pass(PRESS_WAIT_SHOWN_MS - 1);
  other.pass(PRESS_WAIT_SHOWN_MS);
  expect(pressed.shown).toEqual([]);
  pressed.pass(1);
  expect(pressed.shown).toEqual([true]);
  answer.reject(new Error("The Mate is not connected"));
  await settled();
  expect(pressed.shown).toEqual([true, false]);
  expect(other.shown).toEqual([]);

  const quick = button();
  quick.press(() => waitOfPress(Promise.resolve("went")));
  await settled();
  quick.pass(PRESS_WAIT_SHOWN_MS);
  expect(quick.shown).not.toContain(true);
});
