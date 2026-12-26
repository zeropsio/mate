import type { StandUpHandedOver } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  mateSetupHandOver,
  mateStandUpConversation,
  mateStandUpHoldsComposer,
  type MateStandUpRun,
} from "./mateStandUp";

// witness: apps/web/src/zerops/mateStandUp.ts | if (record?.kind === "went") return record; → if (record?.kind === "failed") return record;
it("CDS-HANDEDOVER: A setup's failure handed to the agent reads as the Mate says, whatever this tab last heard, and is offered again with the reason once that turn never started; breaks: a second tab or a reload offers what the agent already works on, or the tab that pressed never hears it did not start", () => {
  const went: StandUpHandedOver = { kind: "went" };
  const failed: StandUpHandedOver = {
    kind: "failed",
    words: "The agent's turn ended before it started: no agent is signed in",
  };
  expect(mateSetupHandOver(went, undefined)).toEqual({ kind: "went" });
  expect(mateSetupHandOver(went, { kind: "unreachable" })).toEqual({ kind: "went" });
  expect(mateSetupHandOver(failed, { kind: "went" })).toEqual(failed);
  expect(mateSetupHandOver(failed, { kind: "sending" })).toEqual({ kind: "sending" });
  expect(mateSetupHandOver(null, { kind: "refused" })).toEqual({ kind: "refused" });
});

// witness: apps/web/src/zerops/mateStandUp.ts | if (input.runs.some((run) => run.principal.kind === "standup" && runBegan(run))) return "started"; → if (input.runs.length < 0) return "started";
it("CDS-STANDUPWRITE: The person who added a Mate writes to it from the moment its stand-up works, though it has said nothing yet, and not while that run waits to start or failed before its first step; breaks: the composer stays hidden until every preview is built", () => {
  const holds = (state: MateStandUpRun["state"], end: MateStandUpRun["end"] = null, items = 0) =>
    mateStandUpHoldsComposer({
      marker: { by: "ada" },
      viewer: "ada",
      conversation: mateStandUpConversation({
        main: true,
        messageCount: 0,
        runs: [
          {
            principal: { kind: "standup", startedBy: "ada" },
            state,
            end,
            summary: { items, calls: {}, answerItemId: null, lastItemSeq: null },
          },
        ],
        live: true,
      }),
    });
  expect(holds("queued")).toBe(true);
  expect(holds("admitted")).toBe(true);
  expect(holds("sending")).toBe(true);
  expect(holds("running")).toBe(false);
  expect(holds("waiting")).toBe(false);
  expect(holds("ended", { kind: "completed" })).toBe(false);
  const failed = { kind: "failed", reason: "no agent is signed in", next: null } as const;
  expect(holds("ended", failed)).toBe(true);
  expect(holds("ended", failed, 1)).toBe(false);
});
