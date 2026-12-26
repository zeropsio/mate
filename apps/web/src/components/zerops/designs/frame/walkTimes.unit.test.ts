import { expect, it } from "vite-plus/test";

import { FRAME_PROTOCOL, readFrameMessage } from "./protocol";

const box = (y: number) => ({ x: 184, y, width: 504, height: 40 });

// witness: apps/web/src/components/zerops/designs/frame/protocol.ts | at: Math.min(Math.max(0, step.at), WALK_AT_MOST_MS), → at: Math.min(Math.max(0, step.at), 2000),
it("FRM-WALK-TIMES: Every step of a walk reaches the canvas at the time its frame draws it in, however long the walk, so its writer's pointer is at each element as it comes; breaks: on a page drawn over six seconds every step after the second arrives at two, and the pointer waits at the page's foot while the page draws itself above it", () => {
  const times = [420, 1740, 3450, 5340, 6000];
  const read = readFrameMessage({
    protocol: FRAME_PROTOCOL,
    message: {
      kind: "walk",
      animated: true,
      steps: times.map((at, index) => ({ kind: "add", at, span: 210, box: box(index * 300) })),
    },
  });
  expect(read?.kind === "walk" ? read.steps.map((step) => step.at) : null).toEqual(times);
});
