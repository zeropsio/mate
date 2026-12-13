import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";
import { expect, it } from "@effect/vitest";

import { forcedUpdateFacts } from "../update/NativeResume.ts";
import { awaitUpdateQuiet, drainMateUpdate, updateHeldWhy } from "./mateUpdateDrain.ts";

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

const drainPorts = (busy: ReadonlyArray<string>, log: Array<string>) => {
  // A change clears the work: a drain that waited for it would drain, which at once it must not.
  let blockers = busy;
  const facts = Effect.sync(() => ({ idle: blockers.length === 0, blockers }));
  return {
    hold: Effect.sync(() => log.push("hold")),
    release: Effect.sync(() => log.push("release")),
    begin: Effect.sync(() => log.push("begin")),
    cancel: Effect.sync(() => log.push("cancel")),
    facts,
    quiesce: facts,
    changed: Effect.sync(() => {
      log.push("waited");
      blockers = [];
    }),
    atOnce: true,
  };
};

// witness: apps/server/src/zerops/mateUpdateDrain.ts |           if (ports.atOnce === true) return false; // work came as admission closed: it opens again →           // at once
it.effect(
  "RH-DRAINATONCE: The release loader's drain is answered at once: busy with its blockers and admission open again, or idle and closed; an automatic one inside the quiet minute is busy on that minute; breaks: the loader's oneshot hangs in the drain for ten minutes, or an update cuts a running turn",
  () =>
    Effect.gen(function* () {
      const log: Array<string> = [];
      expect(yield* drainMateUpdate(drainPorts(["a turn is running"], log))).toEqual({
        drained: false,
        waitedOn: ["a turn is running"],
      });
      expect(log).toEqual(["hold", "begin", "cancel", "release"]);
      expect(yield* drainMateUpdate(drainPorts([], []))).toEqual({ drained: true });
      const quiet = Effect.succeed({ idle: true, blockers: [], lastTurnEndedAt: 0 });
      const automatic = yield* drainMateUpdate({ ...drainPorts([], []), quiet });
      expect(automatic.drained).toBe(false);
    }),
);

// witness: apps/server/src/zerops/mateUpdateDrain.ts |       if (wait === 0) return; →       return;
it.effect(
  "RH-DRAINWAKE: Behind a busy answer the server waits, admission open, until the Mate is idle and a quiet minute has passed since its last turn, and only then goes on to wake the loader; breaks: the loader is woken into the same busy answer, or never woken and the update waits for the hourly timer",
  () =>
    Effect.gen(function* () {
      const quiet = Effect.succeed({ idle: true, blockers: [], lastTurnEndedAt: 0 });
      const waiter = yield* Effect.forkChild(awaitUpdateQuiet({ changed: Effect.never, quiet }));
      yield* TestClock.adjust("59 seconds");
      expect(waiter.pollUnsafe()).toBeUndefined();
      yield* TestClock.adjust("1 second");
      yield* Fiber.join(waiter);
    }),
);
