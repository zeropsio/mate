import { expect, it } from "vite-plus/test";

import { hearPath, stepPlayback, type HandPlayback, type HandPoint } from "./handPlayback";

/** A hand along x at half a pixel a millisecond, one point every 16 ms. */
const hand = (from: number, until: number, x = 0): Array<HandPoint> =>
  Array.from({ length: Math.floor((until - from) / 16) + 1 }, (_, index) => ({
    t: from + index * 16,
    x: x + index * 8,
    y: 0,
  }));

/** What the other side shows each frame: words every 50 ms of the hand's clock, each the last 120 ms, arriving late by `late`. */
function watch(points: ReadonlyArray<HandPoint>, until: number, late: (word: number) => number) {
  const words: Array<{ at: number; path: Array<HandPoint> }> = [];
  for (let said = 50, word = 0; said <= until; said += 50, word += 1) {
    const known = points.filter((point) => point.t <= said);
    const from = Math.max(0, known.findIndex((point) => point.t >= said - 120) - 1);
    const path = known.slice(from);
    const last = words.at(-1);
    // A hand standing still says nothing.
    if (last && last.path.at(-1)!.t === path.at(-1)!.t) continue;
    words.push({ at: said + late(word), path });
  }
  let playback: HandPlayback | null = null;
  const frames: Array<{ now: number; x: number }> = [];
  let next = 0;
  for (let now = 0; now <= until + 400; now += 1000 / 60) {
    while (next < words.length && words[next]!.at <= now) {
      playback = hearPath(playback, words[next]!.path, words[next]!.at, 100);
      next += 1;
    }
    if (playback) frames.push({ now, x: stepPlayback(playback, now).x });
  }
  return frames;
}

// witness: apps/web/src/components/zerops/designs/people/handPlayback.ts | const BRAKE_MS = 10; → const BRAKE_MS = 60;
it("PPL-HANDPACE: Another person's pointer plays their hand at its own pace a short, steady time behind, whatever the arrival of their words: each frame moves within a tenth of the hand's speed, never backwards, never more than 150 ms behind; breaks: the pointer lurches with every word, or runs back along its path", () => {
  const jitter = [0, 14, 3, 19, 8, 0, 11, 17, 5, 2];
  const frames = watch(hand(0, 3000), 3000, (word) => 30 + jitter[word % jitter.length]!);
  const steady = frames.filter((frame) => frame.now > 800 && frame.now < 3000);
  for (let index = 1; index < steady.length; index += 1) {
    const speed = (steady[index]!.x - steady[index - 1]!.x) / (1000 / 60);
    expect(speed).toBeGreaterThan(0.5 * 0.9);
    expect(speed).toBeLessThan(0.5 * 1.12);
    expect(steady[index]!.now - steady[index]!.x / 0.5).toBeLessThan(150);
  }
});

// witness: apps/web/src/components/zerops/designs/people/handPlayback.ts | if (unbroken && point.t - previous.t > stillMs) → if (!unbroken && point.t - previous.t > stillMs)
it("PPL-HANDSTOP: A hand that stops is a pointer that stands where it stopped, never past it, and when the hand moves on the pointer follows as closely as before the stop; breaks: the pointer creeps on over the rest, or comes back a whole rest late", () => {
  // It goes until 1008 ms, stands still, and goes on at 2000 ms (its first move said at 2016).
  const points = [...hand(0, 1008), ...hand(2016, 2600, 512)];
  const frames = watch(points, 2600, () => 30);
  const resting = frames.filter((frame) => frame.now > 1200 && frame.now < 2000);
  expect(resting.every((frame) => frame.x === 504)).toBe(true);
  const handAt = (x: number) => (x <= 504 ? x / 0.5 : 2000 + (x - 504) / 0.5);
  const behind = (frames: ReadonlyArray<{ now: number; x: number }>) =>
    Math.max(...frames.map((frame) => frame.now - handAt(frame.x)));
  const before = frames.filter((frame) => frame.now > 600 && frame.now < 1000);
  const after = frames.filter((frame) => frame.now > 2400 && frame.now < 2600);
  expect(behind(after)).toBeLessThan(behind(before) + 20);
});
