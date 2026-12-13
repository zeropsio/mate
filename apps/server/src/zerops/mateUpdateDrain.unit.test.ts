import * as Effect from "effect/Effect";
import { expect, it } from "@effect/vitest";

import { forcedUpdateFacts } from "../update/NativeResume.ts";
import { drainAllowed, mateUpdateExitVerdict, updateHeldWhy } from "./mateUpdateDrain.ts";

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

// witness: apps/server/src/zerops/mateUpdateDrain.ts | .filter(({ reason }) => !overridableBlocker(reason)) → .filter(({ reason }) => overridableBlocker(reason))
it("RH-HELDWHOSE: A drain refused for no turn and no question names the crewmate whose other work holds it, else says that work plainly; a session a restart would not resume, once nothing else holds, is said as the conversation its crewmate or the Mate would lose track of; neither leads with an id, since no Stop ends it; breaks: the version row blames unfinished work for an idle session, or names nobody while a crewmate's work holds the update", () => {
  const names = new Map([["crew-main-mira-1", "Mira"]]);
  const nameOf = (id: string) => names.get(id);
  expect(
    [
      ["crew-main-mira-1: native resume is unsupported", "crew-main-mira-1: unsettled effect"],
      ["crew-main-mira-1: native resume is unsupported", "unsettled worker receipt"],
      ["crew-main-mira-1: native resume binding is missing or disagrees"],
      ["mate-thread: native resume cursor is missing or disagrees"],
      ["a quiet minute after the last turn", "mate-thread: native resume is unsupported"],
    ].map((waitedOn) => updateHeldWhy(waitedOn, nameOf)),
  ).toEqual([
    "Mira's work hasn't finished",
    "Work the Mate started hasn't finished",
    "Mira would lose track of the conversation",
    "The Mate would lose track of a conversation",
    "The Mate would lose track of a conversation",
  ]);
});

// witness: apps/server/src/zerops/mateUpdateDrain.ts | return input.automatic && !input.underLoader ? input.ask : Effect.succeed(true); → return input.automatic ? input.ask : Effect.succeed(true);
it.effect(
  "RH-LOADERDRAIN: Under the release loader an automatic drain asks no organisation's word, since the loader's run asked HQ before it drained, so only the idle facts decide; without the loader the automatic drain still goes on HQ's word and a person's never asks; breaks: an idle loader Mate answers drained:false with no blocker whenever its own link's policy read says no or is silent (env-3)",
  () =>
    Effect.gen(function* () {
      const no = Effect.succeed(false);
      expect(yield* drainAllowed({ automatic: true, underLoader: true, ask: no })).toBe(true);
      expect(yield* drainAllowed({ automatic: true, underLoader: false, ask: no })).toBe(false);
      expect(yield* drainAllowed({ automatic: false, underLoader: false, ask: no })).toBe(true);
    }),
);
