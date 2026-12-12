import { expect, it } from "vite-plus/test";

import { actView } from "./act";
import { PREVIEW_STOP_WORDS } from "./previewStop";

const W = PREVIEW_STOP_WORDS;

// witness: apps/web/src/zerops/act.ts | cue: elapsed >= ACT_CUE_MS, → cue: elapsed > 0,
it("CDS-ACTCLOCK: a press says its working word in the same frame, the wait cue from 1 s, whose wait from 10 s, and the clock never ends it; breaks: a spinner flashing under a second, or a slow answer turned into a failure", () => {
  const working = { stage: "working", sinceMs: 1_000 } as const;
  expect(actView(W, working, 1_000)).toEqual({
    word: "Stopping…",
    busy: true,
    cue: false,
    line: null,
    failure: null,
  });
  expect(actView(W, working, 1_999).cue).toBe(false);
  expect(actView(W, working, 2_000).cue).toBe(true);
  expect(actView(W, working, 10_999).line).toBeNull();
  expect(actView(W, working, 13_500).line).toBe("Waiting on HQ · 12 s");
  expect(actView(W, working, 45_000)).toMatchObject({ busy: true, failure: null });
});

// witness: apps/web/src/zerops/act.ts | return { ...ready, failure: words.failed(state) }; → return { ...ready, failure: state.code };
it("CDS-ACTREFUSED: a refusal is said under the press in the act's words, and the press is ready again; breaks: a toast, or the owner's code shown raw", () => {
  expect(
    actView(W, { stage: "failed", code: "build_not_found", reason: "x", taken: false }, 0),
  ).toEqual({
    word: "Stop",
    busy: false,
    cue: false,
    line: null,
    failure: "That work is no longer available to stop.",
  });
  expect(
    actView(W, { stage: "failed", code: null, reason: "HQ is down", taken: false }, 0).failure,
  ).toBe("HQ is down");
});

// witness: apps/web/src/zerops/previewStop.ts | result === null || result.state === "stopped" ? null : "It had already finished.", → null,
it("CDS-ACTALREADY: a Stop that found its build already ended says so, a stopped one says nothing beside the build's own state, a lost answer says what is known; breaks: 'stopped' credited to a build that had passed", () => {
  expect(actView(W, { stage: "done", result: { buildId: "b", state: "passed" } }, 0).line).toBe(
    "It had already finished.",
  );
  expect(actView(W, { stage: "done", result: { buildId: "b", state: "stopped" } }, 0).line).toBe(
    null,
  );
  expect(actView(W, { stage: "unconfirmed", taken: false, next: null }, 0)).toMatchObject({
    word: "Stop",
    busy: false,
    line: W.unconfirmed,
  });
  expect(actView(W, null, 0)).toMatchObject({ word: "Stop", busy: false, line: null });
});
