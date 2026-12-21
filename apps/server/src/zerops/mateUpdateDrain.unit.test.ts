import { EffectId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";
import { expect, it } from "@effect/vitest";

import { makeUpdateHold } from "../engine/updateAdmission.ts";
import { forcedUpdateFacts } from "../update/NativeResume.ts";
import {
  awaitUpdateQuiet,
  drainMateUpdate,
  holdUntilNextDrain,
  updateCrewHold,
  updateHeldWhy,
} from "./mateUpdateDrain.ts";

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
      expect(log).toEqual(["hold", "begin", "cancel"]);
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

// witness: apps/server/src/zerops/mateUpdateDrain.ts |     handedOver = !drained && ports.atOnce === true; →     handedOver = false;
it.effect(
  "RH-DRAINHOLD: A busy answer to the loader's drain opens admission but keeps the crew held for the wait behind it, while a drain the server waits out itself lets the crew go when it gives up; breaks: a crew that hands its next turn on as one ends is never quiet, and its Mate never updates",
  () =>
    Effect.gen(function* () {
      const atOnce: Array<string> = [];
      yield* drainMateUpdate(drainPorts(["c1: active run"], atOnce));
      expect(atOnce).toEqual(["hold", "begin", "cancel"]);
      const waited: Array<string> = [];
      const ports = {
        ...drainPorts(["c1: active run"], waited),
        atOnce: false,
        changed: Effect.never,
      };
      const drain = yield* Effect.forkChild(drainMateUpdate(ports, "10 minutes"));
      yield* TestClock.adjust("10 minutes");
      yield* Fiber.join(drain);
      expect(waited).toEqual(["hold", "begin", "cancel", "release"]);
    }),
);

// witness: apps/server/src/zerops/mateUpdateDrain.ts |       yield* Fiber.join(bound); →       yield* Effect.void;
it.effect(
  "RH-DRAINHOLDBOUND: Behind a busy answer the crew stays held through the quiet wait and past the loader's wake, until a newer drain takes the hold over, which releases nothing, or the drain deadline, which lets the crew go; breaks: the crew starts a turn between the wake and the loader's drain, or stays held for good when the loader never comes",
  () =>
    Effect.gen(function* () {
      const log: Array<string> = [];
      const ports = {
        changed: Effect.never,
        quiet: Effect.succeed({ idle: true, blockers: [], lastTurnEndedAt: 0 }),
        release: Effect.sync(() => log.push("release")),
        wake: Effect.sync(() => log.push("wake")),
      };
      const waiter = yield* Effect.forkChild(holdUntilNextDrain(ports));
      yield* TestClock.adjust("1 minute");
      expect(log).toEqual(["wake"]);
      yield* TestClock.adjust("9 minutes");
      yield* Fiber.join(waiter);
      expect(log).toEqual(["wake", "release"]);
      const taken: Array<string> = [];
      const older = yield* Effect.forkChild(
        holdUntilNextDrain({ ...ports, release: Effect.sync(() => taken.push("release")) }),
      );
      yield* TestClock.adjust("2 minutes");
      yield* Fiber.interrupt(older);
      yield* TestClock.adjust("10 minutes");
      expect(taken).toEqual([]);
    }),
);

// witness: apps/server/src/zerops/mateUpdateDrain.ts |     now - update.firstDrainAt >= Duration.toMillis(MATE_UPDATE_CREW_PATIENCE) →     now - update.firstDrainAt < Duration.toMillis(MATE_UPDATE_CREW_PATIENCE)
it.effect(
  "RH-CREWPATIENCE: The organisation's automatic update holds a working crew only once it has waited an hour since this server's first drain request, a person's update at once; inside the hour a turn the crew sends on its own goes, also past a hold an older drain left; breaks: every release published mid-piece freezes a working crew's reviews and next pieces until all its running turns end",
  () =>
    Effect.gen(function* () {
      const crew = yield* makeUpdateHold;
      const send = EffectId.make("crew-send");
      const sendWaitsAfter = (automatic: boolean) =>
        Effect.gen(function* () {
          const hold = yield* updateCrewHold({ automatic, force: false, firstDrainAt: 0 }, crew);
          yield* drainMateUpdate({ ...drainPorts(["c1: active run"], []), ...hold });
          return yield* crew.park(send);
        });
      expect(yield* sendWaitsAfter(false)).toBe(true);
      yield* TestClock.adjust("59 minutes");
      expect(yield* sendWaitsAfter(true)).toBe(false);
      yield* TestClock.adjust("1 minute");
      expect(yield* sendWaitsAfter(true)).toBe(true);
    }),
);
