import { expect, it } from "@effect/vitest";

import { forcedUpdateFacts } from "../update/NativeResume.ts";
import { mateUpdateExitVerdict, updateHeldWhy } from "./mateUpdateDrain.ts";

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

// witness: apps/server/src/zerops/mateUpdateDrain.ts | const turn = held.find(({ reason }) => reason === "active run" || reason === "accepted run"); → const turn = held.find(({ reason }) => reason === "active run");
it("RH-HELDWHY: A drain refused for work tells zcp which work in one line: a conversation's turn first, queued or running, named by its crewmate and led by its conversation's id, then its question, else plainly once; breaks: the version row says nothing, or names no turn a person could stop, while an update waits on it", () => {
  const names = new Map([["crew-main-theo-1", "Theo"]]);
  const nameOf = (id: string) => names.get(id);
  expect(
    [
      ["crew-main-theo-1: unsettled effect", "crew-main-theo-1: active run"],
      ["mate-thread: accepted run"],
      ["agent login in progress", "crew-main-theo-1: open request"],
      ["a quiet minute after the last turn"],
      ["crew operation running"],
      [],
    ].map((waitedOn) => updateHeldWhy(waitedOn, nameOf)),
  ).toEqual([
    "crew-main-theo-1: Theo's turn hasn't finished",
    "mate-thread: A turn hasn't finished",
    "crew-main-theo-1: Theo's question waits for an answer",
    "A turn ended less than a minute ago",
    "Work the Mate started hasn't finished",
    undefined,
  ]);
});
