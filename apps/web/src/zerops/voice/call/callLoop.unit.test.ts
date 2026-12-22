import { describe, expect, it } from "vite-plus/test";

import { CallFigure, type CallLevels, SILENCE } from "./callFigure";
import { createCallLoop } from "./callLoop";

const SHAPE = { size: 44, faceX: 38, turn: 120, sink: 0 };

function drawn(reduced = false) {
  let now = 0;
  let next: ((now: number) => void) | undefined;
  let timer: { readonly at: number; readonly callback: () => void } | undefined;
  let levels: CallLevels = SILENCE;
  const figure = new CallFigure(SHAPE, () => 0.5);
  figure.resize(720);
  const loop = createCallLoop(
    {
      now: () => now,
      requestFrame: (callback) => {
        next = callback;
        return 1;
      },
      cancelFrame: () => {
        next = undefined;
      },
      after: (ms, callback) => {
        timer = { at: now + ms, callback };
        return () => {
          timer = undefined;
        };
      },
      reducedMotion: () => reduced,
    },
    figure,
    { levels: () => levels, draw: () => undefined },
  );
  return {
    figure,
    loop,
    hear: (heard: Partial<CallLevels>) => {
      levels = { ...SILENCE, ...heard };
    },
    /** Lets time pass; how many frames were drawn in it. */
    run: (seconds: number) => {
      let frames = 0;
      for (const until = now + seconds * 1000; now < until;) {
        now += 1000 / 60;
        if (timer !== undefined && timer.at <= now) {
          const { callback } = timer;
          timer = undefined;
          callback();
        }
        if (next === undefined) continue;
        const frame = next;
        next = undefined;
        frame(now);
        frames += 1;
      }
      return frames;
    },
    awake: () => next !== undefined,
    face: () => figure.faces()[0]?.face,
  };
}

/** A call that stands, the Mate's face in its place. */
function onACall(reduced = false) {
  const call = drawn(reduced);
  call.figure.call(600);
  call.loop.wake();
  call.run(1);
  call.figure.answered();
  call.figure.strike("listening");
  call.loop.wake();
  call.run(3);
  return call;
}

describe("the Mate on a call", () => {
  // witness: apps/web/src/zerops/voice/call/callLoop.ts | if (figure.busy()) { → if (true) {
  it("VCH-SLEEPS: Between two blinks nothing is drawn; with reduced motion nothing at all", () => {
    const moving = onACall();
    // Ten quiet seconds hold two or three blinks of a quarter of a second.
    expect(moving.run(10)).toBeLessThan(120);
    const still = onACall(true);
    expect(still.run(10)).toBe(0);
  });

  // witness: apps/web/src/zerops/voice/call/callFigure.ts | this.runPace = Math.abs(from - this.shape.faceX) / RUN_S; → this.runPace = 0;
  it("VCH-RUNS: It runs from the press that called it to its place", () => {
    const { figure, loop, run, face } = drawn();
    figure.call(600);
    loop.wake();
    run(0.2);
    expect(face()!.x).toBeGreaterThan(300);
    run(0.8);
    expect(face()!.x).toBeCloseTo(38, 0);
  });

  // witness: apps/web/src/zerops/voice/call/callFigure.ts | const fromYou = Math.max(0, until - x); → const fromYou = x;
  it("VCH-MARKS: Each voice stands highest at its speaker's end of the edge, moving or still, and in silence nothing stands on it", () => {
    for (const reduced of [false, true]) {
      const highest = (heard: Partial<CallLevels>) => {
        const call = onACall(reduced);
        expect(call.figure.marks(7)).toEqual([]);
        call.hear(heard);
        call.loop.wake();
        call.run(3);
        return call.figure.marks(7).reduce((best, mark) => (mark.half > best.half ? mark : best));
      };
      const mate = highest({ mate: 1 });
      expect(mate.by).toBe("mate");
      expect(mate.x).toBeLessThan(180);
      const you = highest({ you: 1 });
      expect(you.by).toBe("you");
      expect(you.x).toBeGreaterThan(540);
    }
  });

  // witness: apps/web/src/zerops/voice/call/callFigure.ts | this.change(since < SINK_AFTER_S && !this.still ? "bye" : "gone"); → this.change("bye");
  it("VCH-LEAVES: The end takes the face and its marks away, and then nothing runs", () => {
    for (const reduced of [false, true]) {
      const { figure, loop, run, awake } = onACall(reduced);
      figure.leave();
      loop.wake();
      run(2);
      expect(figure.isGone()).toBe(true);
      expect(figure.faces()).toEqual([]);
      expect(run(20)).toBe(0);
      expect(awake()).toBe(false);
    }
  });

  // witness: apps/web/src/zerops/voice/call/callFigure.ts | this.yours[this.newest] = this.you * (1 - this.muted); → this.yours[this.newest] = this.you;
  it("VCH-MUTED: Muted, your voice does not show and your end of the edge is dotted", () => {
    const { figure, loop, run, hear } = onACall();
    figure.mute(true);
    hear({ you: 1 });
    loop.wake();
    run(3);
    expect(figure.marks(7)).toEqual([]);
    expect(figure.dots()?.to).toBe(706);
  });
});
