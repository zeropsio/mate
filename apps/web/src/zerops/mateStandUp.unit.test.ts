import type { StandUpHandedOver } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { mateSetupHandOver } from "./mateStandUp";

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
