import { expect, it } from "@effect/vitest";
import type { MateMessage } from "@t3tools/contracts";

import { toldOf } from "./MessageWork.ts";

const message = (kind: "ask" | "answer" | "follow-up") =>
  ({
    id: "m-1",
    chainId: "m-1",
    kind,
    hop: 1,
    from: { projectId: "p-b", projectName: "Notes", mateName: "Bee" },
    words: "Done, the new heading is on the Draft.",
    sentAt: "2026-12-21T10:00:00.000Z",
  }) satisfies MateMessage;

// witness: apps/server/src/zerops/work/MessageWork.ts | end your answer with its preview address → end your answer
it("MW-PREVIEW-ASK: a Mate asked by another ends its answer with its Draft's preview address", () => {
  expect(toldOf(message("ask"))).toContain("end your answer with its preview address");
});

// witness: apps/server/src/zerops/work/MessageWork.ts | give it to your owner as a link → give it to your owner
it("MW-PREVIEW-LINK: an answer's or follow-up's preview address goes on to the owner as a link", () => {
  for (const kind of ["answer", "follow-up"] as const)
    expect(toldOf(message(kind))).toContain("give it to your owner as a link");
});
