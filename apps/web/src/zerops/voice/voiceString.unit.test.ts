import { describe, expect, it } from "vite-plus/test";

import { createVoiceString, type VoiceStringFrame } from "./voiceString";

function strung(reduced = false) {
  let now = 0;
  let next: ((now: number) => void) | undefined;
  let level = 0;
  const drawn: VoiceStringFrame[] = [];
  const string = createVoiceString(
    {
      now: () => now,
      requestFrame: (callback) => {
        next = callback;
        return 1;
      },
      cancelFrame: () => {
        next = undefined;
      },
      reducedMotion: () => reduced,
    },
    { level: () => level, width: () => 720, height: () => 7, draw: (frame) => drawn.push(frame) },
  );
  return {
    string,
    drawn,
    hear: (value: number) => {
      level = value;
    },
    /** Frames for this long; how many ran. */
    run: (seconds: number) => {
      let ran = 0;
      for (const until = now + seconds * 1000; now < until && next !== undefined; ran += 1) {
        now += 1000 / 60;
        const frame = next;
        next = undefined;
        frame(now);
      }
      return ran;
    },
    awake: () => next !== undefined,
  };
}

describe("the voice's line", () => {
  // witness: apps/web/src/zerops/voice/voiceString.ts | if (!moves) { → if (false) {
  it("VW-SLEEPS: The line draws while a voice moves in it and then sleeps, still or moving", () => {
    for (const reduced of [false, true]) {
      const edge = strung(reduced);
      edge.hear(0.8);
      edge.string.wake();
      expect(edge.run(1)).toBeGreaterThan(50);
      expect(edge.awake()).toBe(true);
      edge.hear(0);
      edge.run(6);
      expect(edge.awake()).toBe(false);
      expect(edge.drawn.at(-1)).toEqual({ kind: "still" });
    }
  });

  // witness: apps/web/src/zerops/voice/voiceString.ts | Math.exp(-Math.max(0, away) / reach) → 1
  it("VW-SHAPE: The voice is strongest at the person's end and still in the corners", () => {
    const edge = strung();
    edge.hear(1);
    edge.string.wake();
    edge.run(3);
    const frame = edge.drawn.at(-1);
    if (frame?.kind !== "line") throw new Error("no line drawn");
    const strongest = (from: number, to: number) =>
      Math.max(...frame.points.filter(({ x }) => x >= from && x < to).map(({ voice }) => voice));
    expect(strongest(540, 720)).toBeGreaterThan(3 * strongest(0, 180));
    expect(frame.points[0]?.y).toBeCloseTo(0);
    expect(frame.points.at(-1)?.y).toBeCloseTo(0);
  });
});
