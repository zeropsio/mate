import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";
import { expect, it } from "@effect/vitest";

import type { CrewHold } from "../update/MateUpdateDrain.ts";
import { forcedUpdateFacts } from "../update/NativeResume.ts";
import {
  DESIGN_UNSAVED,
  awaitUpdateQuiet,
  drainMateUpdate,
  crewHoldOf,
  holdUntilNextDrain,
  stoppableFirst,
  updateHeldWhy,
  type UpdateOwnerFacts,
} from "./mateUpdateDrain.ts";

// witness: apps/server/src/update/NativeResume.ts | return at >= 0 && overridableReason(blocker.slice(at + 2)); → return at >= 0;
it("RH27: An operator's forced update passes only a native resume blocker and a run that stopped answering, bare or after its conversation's id; every other blocker, a running turn among them, still holds it; breaks: a forced update cuts a person's running turn", () => {
  expect(
    forcedUpdateFacts({
      idle: false,
      blockers: [
        "native resume is unsupported",
        "c1: native resume cursor is missing or disagrees",
        "c2: unresponsive run",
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
it("RH-HELDWHY: A drain refused for work tells zcp which work in one line: a conversation's turn first, queued or running, named by its crewmate and led by its conversation's id, then one that stopped answering, then its question, else plainly once; breaks: the version row says nothing, or names no turn a person could stop, while an update waits on it", () => {
  const names = new Map([["crew-main-theo-1", "Theo"]]);
  const nameOf = (id: string) => names.get(id);
  expect(
    [
      ["crew-main-theo-1: unsettled effect", "crew-main-theo-1: active run"],
      ["mate-thread: accepted run"],
      ["crew-main-theo-1: unresponsive run", "mate-thread: open request"],
      ["agent login in progress", "crew-main-theo-1: open request"],
      ["a quiet minute after the last turn"],
      ["crew operation running"],
      [],
    ].map((waitedOn) => updateHeldWhy(waitedOn, nameOf)),
  ).toEqual([
    "crew-main-theo-1: Theo's turn hasn't finished",
    "mate-thread: A turn hasn't finished",
    "crew-main-theo-1: Theo's turn stopped answering",
    "crew-main-theo-1: Theo's question waits for an answer",
    "A turn ended less than a minute ago",
    "Work the Mate started hasn't finished",
    undefined,
  ]);
});

// witness: apps/server/src/zerops/mateUpdateDrain.ts | return [...waitedOn.filter(stoppable), ...waitedOn.filter((blocker) => !stoppable(blocker))]; → return [...waitedOn];
it("RH-STOPPABLE: A busy drain answers a conversation's run or question before the pump's work, since the loader records only the first blocker; the rest keep their order; breaks: a Mate whose turn runs a helper shows the raw wait and no Stop it", () => {
  expect(
    stoppableFirst([
      "c1: live background work",
      "live provider call",
      "c1: active run",
      "c2: open request",
      "c3: unresponsive run",
      "terminal open",
    ]),
  ).toEqual([
    "c1: active run",
    "c2: open request",
    "c3: unresponsive run",
    "c1: live background work",
    "live provider call",
    "terminal open",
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
  const facts = Effect.sync(() => ({
    idle: blockers.length === 0,
    blockers,
    crewHold: "crew" as const,
  }));
  return {
    hold: () => Effect.sync(() => log.push("hold")),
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

const quietAt = (lastTurnEndedAt: number) =>
  Effect.succeed({ idle: true, blockers: [], crewHold: "crew" as const, lastTurnEndedAt });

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
      expect(log).toEqual(["begin", "hold", "cancel"]);
      expect(yield* drainMateUpdate(drainPorts([], []))).toEqual({ drained: true });
      const automatic = yield* drainMateUpdate({ ...drainPorts([], []), quiet: quietAt(0) });
      expect(automatic.drained).toBe(false);
    }),
);

// witness: apps/server/src/zerops/mateUpdateDrain.ts |       if (wait === 0) return; →       return;
it.effect(
  "RH-DRAINWAKE: Behind a busy answer the server waits, admission open, until the Mate is idle and a quiet minute has passed since its last turn, and only then goes on to wake the loader; breaks: the loader is woken into the same busy answer, or never woken and the update waits for the hourly timer",
  () =>
    Effect.gen(function* () {
      const waiter = yield* Effect.forkChild(
        awaitUpdateQuiet({
          changed: Effect.never,
          quiet: quietAt(0),
          followCrew: () => Effect.void,
        }),
      );
      yield* TestClock.adjust("59 seconds");
      expect(waiter.pollUnsafe()).toBeUndefined();
      yield* TestClock.adjust("1 second");
      yield* Fiber.join(waiter);
    }),
);

// witness: apps/server/src/zerops/mateUpdateDrain.ts |     input.lastStepAt ?? -Infinity, →     -Infinity,
it.effect(
  "RH-DRAWNQUIET: A person's step on a design holds an automatic update for the same quiet minute a turn's end does, the later of the two, and says so; a design not saved yet holds it and says that; breaks: a Mate restarts for its update under a hand at work on its canvas, and the step typed then is lost",
  () =>
    Effect.gen(function* () {
      const drawn = Effect.succeed({
        idle: true,
        blockers: [],
        crewHold: "crew" as const,
        lastTurnEndedAt: 0,
        lastStepAt: 30_000,
      });
      const waiter = yield* Effect.forkChild(
        awaitUpdateQuiet({ changed: Effect.never, quiet: drawn, followCrew: () => Effect.void }),
      );
      yield* TestClock.adjust("89 seconds");
      expect(waiter.pollUnsafe()).toBeUndefined();
      yield* TestClock.adjust("1 second");
      yield* Fiber.join(waiter);
      const busy = yield* drainMateUpdate({
        ...drainPorts([], []),
        quiet: Effect.succeed({
          idle: true,
          blockers: [],
          crewHold: "crew" as const,
          lastTurnEndedAt: 0,
          lastStepAt: 80_000,
        }),
      });
      expect(busy).toEqual({
        drained: false,
        waitedOn: ["a quiet minute after the last step on a design"],
      });
      expect(updateHeldWhy(busy.drained ? [] : busy.waitedOn, () => undefined)).toBe(
        "A design changed less than a minute ago",
      );
      expect(updateHeldWhy([DESIGN_UNSAVED], () => undefined)).toBe("A design isn't saved yet");
      expect(
        crewHoldOf({
          update: { automatic: false, force: false },
          owners: owners({ designs: [DESIGN_UNSAVED] }),
          crew: new Set(),
        }),
      ).toBe("reports");
    }),
);

// witness: apps/server/src/zerops/mateUpdateDrain.ts |     handedOver = !drained && ports.atOnce === true; →     handedOver = false;
it.effect(
  "RH-DRAINHOLD: A busy answer to the loader's drain opens admission but keeps the crew held for the wait behind it, while a drain the server waits out itself lets the crew go when it gives up; breaks: a crew that hands its next turn on as one ends is never quiet, and its Mate never updates",
  () =>
    Effect.gen(function* () {
      const atOnce: Array<string> = [];
      yield* drainMateUpdate(drainPorts(["c1: active run"], atOnce));
      expect(atOnce).toEqual(["begin", "hold", "cancel"]);
      const waited: Array<string> = [];
      const ports = {
        ...drainPorts(["c1: active run"], waited),
        atOnce: false,
        changed: Effect.never,
      };
      const drain = yield* Effect.forkChild(drainMateUpdate(ports, "10 minutes"));
      yield* TestClock.adjust("10 minutes");
      yield* Fiber.join(drain);
      expect(waited).toEqual(["begin", "hold", "cancel", "release"]);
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
        quiet: quietAt(0),
        hold: () => Effect.sync(() => log.push("hold")),
        release: Effect.sync(() => log.push("release")),
        wake: Effect.sync(() => log.push("wake")),
      };
      const waiter = yield* Effect.forkChild(holdUntilNextDrain(ports));
      yield* TestClock.adjust("1 minute");
      expect(log).toEqual(["hold", "wake"]);
      yield* TestClock.adjust("9 minutes");
      yield* Fiber.join(waiter);
      expect(log).toEqual(["hold", "wake", "release"]);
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

/** Each owner idle but those named, each named one busy with the blockers given. */
const owners = (busy: Partial<Record<keyof UpdateOwnerFacts, ReadonlyArray<string>>>) => {
  const fact = (blockers: ReadonlyArray<string> = []) => ({
    idle: blockers.length === 0,
    blockers,
  });
  return {
    engine: fact(busy.engine),
    provider: fact(busy.provider),
    crew: fact(busy.crew),
    terminals: fact(busy.terminals),
    clients: fact(busy.clients),
    logins: fact(busy.logins),
    designs: fact(busy.designs),
  };
};

// witness: apps/server/src/zerops/mateUpdateDrain.ts |     return named === undefined || input.crew.has(named.id); →     return true;
it("RH-CREWHOLDHELPS: A drain holds the crew only while the crew's own work is all that keeps the Mate busy: a crewmate's run, with the machinery that carries it, is held; another conversation's run or question, a terminal, a client's operation or an agent login lets the crew go on, its reports to the Mate held; breaks: the crew stops for an hour behind the Mate's own long run, which holding it cannot end, or each report starts the Mate's next turn and the update the person asked for never finds its moment", () => {
  const update = { automatic: false, force: false };
  const crew = new Set(["crew-main-rhea-1", "crew-main-lead-1"]);
  const rows: ReadonlyArray<readonly [UpdateOwnerFacts, CrewHold]> = [
    [owners({ engine: ["crew-main-rhea-1: active run"] }), "crew"],
    [
      owners({
        engine: ["crew-main-rhea-1: active run", "unsettled worker receipt"],
        provider: ["provider:crew-main-rhea-1/s/1"],
        crew: ["crew operation running"],
      }),
      "crew",
    ],
    [owners({ engine: ["crew-main-rhea-1: active run", "mate-thread: active run"] }), "reports"],
    [owners({ engine: ["crew-main-lead-1: active run", "mate-thread: open request"] }), "reports"],
    [owners({ engine: ["crew-main-rhea-1: active run"], terminals: ["terminal:t/1"] }), "reports"],
    [
      owners({ engine: ["crew-main-rhea-1: active run"], clients: ["accepted client operation"] }),
      "reports",
    ],
    [
      owners({ engine: ["crew-main-rhea-1: active run"], logins: ["agent login in progress"] }),
      "reports",
    ],
    [owners({}), "crew"],
  ];
  expect(rows.map(([read]) => crewHoldOf({ update, owners: read, crew }))).toEqual(
    rows.map(([, held]) => held),
  );
});

// witness: apps/server/src/zerops/mateUpdateDrain.ts |       if (holds === held) return Effect.void; →       if (held !== undefined) return Effect.void;
it.effect(
  "RH-CREWHOLDFOLLOWS: A wait holds the crew from the moment the crew's work is all that is left and lets it go the moment other work comes back, as the work changes; breaks: a crew held while the Mate's own run went on stays held after it ends, or one held once stays held behind the Mate's next run",
  () =>
    Effect.gen(function* () {
      const log: Array<string> = [];
      const readings: ReadonlyArray<CrewHold> = ["none", "crew", "crew", "reports", "none", "crew"];
      let at = 0;
      const quiet = Effect.sync(() => ({
        idle: at === readings.length - 1,
        blockers: [],
        crewHold: readings[at]!,
        lastTurnEndedAt: undefined,
      }));
      yield* holdUntilNextDrain({
        changed: Effect.sync(() => void (at += 1)),
        quiet,
        hold: (what) => Effect.sync(() => log.push(`hold ${what}`)),
        release: Effect.sync(() => log.push("release")),
        wake: Effect.interrupt,
      }).pipe(Effect.exit);
      expect(log).toEqual(["release", "hold crew", "hold reports", "release", "hold crew"]);
    }),
);

// witness: apps/server/src/zerops/mateUpdateDrain.ts |   if (update.automatic && !update.force) return "none"; →   if (update.automatic && update.force) return "none";
it("RH-CREWPATIENCE: The organisation's automatic update never holds a working crew, however long it waits; a person's update or a forced one does at once; breaks: every release published while a crew works freezes its reviews and next pieces for ten minutes at a time, over and over, and seldom updates the Mate", () => {
  const crew = new Set(["crew-main-rhea-1"]);
  const read = owners({ engine: ["crew-main-rhea-1: active run"] });
  const rows: ReadonlyArray<readonly [boolean, boolean, CrewHold]> = [
    [true, false, "none"],
    [false, false, "crew"],
    [true, true, "crew"],
  ];
  expect(
    rows.map(([automatic, force]) =>
      crewHoldOf({ update: { automatic, force }, owners: read, crew }),
    ),
  ).toEqual(rows.map(([, , held]) => held));
});
