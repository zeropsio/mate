import { expect, it } from "@effect/vitest";

import { forcedUpdateFacts } from "../update/NativeResume.ts";
import { mateUpdateExitVerdict } from "./mateUpdateDrain.ts";

const fence = { ownBootId: "boot-b", askedBootId: "boot-b", drainHeld: true, exiting: false };

// witness: apps/server/src/zerops/mateUpdateDrain.ts | if (!input.drainHeld) return { exiting: false, why: "no drain holds admission closed" }; → if (input.drainHeld) return { exiting: false, why: "no drain holds admission closed" };
it("RH26: zcp's update exit goes only on this boot's own id while the drain that answered yes still holds, and once latched every later exit is the same yes; breaks: a stale or early exit stops the Mate under a person's running turn", () => {
  expect(mateUpdateExitVerdict(fence).exiting).toBe(true);
  expect(mateUpdateExitVerdict({ ...fence, askedBootId: "boot-a" }).exiting).toBe(false);
  expect(mateUpdateExitVerdict({ ...fence, drainHeld: false }).exiting).toBe(false);
  expect(
    mateUpdateExitVerdict({ ...fence, askedBootId: "boot-a", drainHeld: false, exiting: true })
      .exiting,
  ).toBe(true);
});

// witness: apps/server/src/update/NativeResume.ts | return at >= 0 && blocker.slice(at + 2).startsWith(NATIVE_RESUME_BLOCKER); → return at >= 0;
it("RH27: An operator's forced update passes only a native resume blocker, bare or after its conversation's id; every other blocker, a running turn among them, still holds it; breaks: a forced update cuts a person's running turn", () => {
  expect(
    forcedUpdateFacts({
      idle: false,
      blockers: [
        "native resume is unsupported",
        "c1: native resume cursor is missing or disagrees",
      ],
    }),
  ).toEqual({ idle: true, blockers: [] });
  expect(
    forcedUpdateFacts({
      idle: false,
      blockers: ["c1: native resume binding is missing or disagrees", "c2: turn running"],
    }),
  ).toEqual({ idle: false, blockers: ["c2: turn running"] });
});
