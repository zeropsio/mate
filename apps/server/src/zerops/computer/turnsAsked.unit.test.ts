import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import { EngineSignals } from "../../engine/EngineSignals.ts";
import * as Deferred from "effect/Deferred";
import * as Queue from "effect/Queue";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ItemId, ProviderInstanceId, RunId } from "@t3tools/contracts";
import { makeEngineWorld, mate } from "../../engine/testing/pump/engineWorld.ts";
import { askedNow, mergeTurns, decodeTurns, makeTurnsAsked, readTurnsAsked } from "./turnsAsked.ts";
import { servingWorld } from "./testing/servingWorld.ts";

const mine = { run: "a", from: 1000, to: 2000, for: "one", why: "person" } as const;
const other = { run: "b", from: 2000, to: 3000, for: "two", why: "task" } as const;
const yes = { theirs: true };
const no = (why: string) => ({ theirs: false, why });
const running = {
  id: "a",
  joins: null,
  askedBy: "one",
  state: "running",
  startedAt: 1100,
  endedAt: null,
  principal: { kind: "person", subject: "one" },
  trigger: { kind: "person", itemId: ItemId.make("item") },
  personBody: null,
} as const;
const open = { ...mine, to: null };

// witness: apps/server/src/zerops/computer/turnsAsked.ts | start + 300 → start + 299
it("YC-TA-1: A command can start up to 300 ms before its person's turn", () => {
  expect(askedNow([mine], [1000, 700], "one", 1500)).toEqual(yes);
  expect(askedNow([mine], [699], "one", 1500)).toEqual(no("other"));
});
// witness: apps/server/src/zerops/computer/turnsAsked.ts | root && matches.length === 0 → matches.length === 0
it("YC-TA-2: Between turns a program from the person's turn can start another process", () => {
  expect(askedNow([mine], [2300, 1200], "one", 2500)).toEqual(yes);
});
// witness: apps/server/src/zerops/computer/turnsAsked.ts | turn.for !== person && covers(turn, now) → turn.for === null && covers(turn, now)
it("YC-TA-3: A colleague's current turn stops an earlier program", () => {
  expect(askedNow([mine, other], [1500], "one", 2300)).toEqual(no("task"));
});
// witness: apps/server/src/zerops/computer/turnsAsked.ts | start < turn.to → start <= turn.to
it("YC-TA-4: A command begun at the next turn's boundary stays that turn's in an older shell", () => {
  expect(askedNow([mine, other], [2000, 1500], "one", 3500)).toEqual(no("task"));
  expect(askedNow([mine, other], [2000], "two", 3500)).toEqual(yes);
});
// witness: apps/server/src/zerops/computer/turnsAsked.ts | matches.find((turn) => turn.for !== person) → matches.find((turn) => turn.for === null)
it("YC-TA-5: A person's new turn cannot claim a program from a colleague's turn", () => {
  expect(askedNow([mine, other], [2200, 1900], "two", 2500)).toEqual(no("person"));
});
// witness: apps/server/src/zerops/computer/turnsAsked.ts | run.askedBy !== turn.for → run.askedBy === turn.for
it("YC-TA-6: A turn that loses its asker no longer owns earlier commands", () => {
  const turns = mergeTurns([open], { a: { ...running, askedBy: null } }, 1400);
  expect(askedNow(turns, [1200], "one", 1500)).toEqual(no("unknown"));
  const old = mergeTurns([], { a: { ...running, askedBy: null } }, 1400);
  expect(old[0]?.why).toBe("unknown");
  expect(askedNow(old, [1200], "one", 1500)).toEqual(no("unknown"));
});
// witness: apps/server/src/zerops/computer/turnsAsked.ts | run?.endedAt ?? now → now
it("YC-TA-7: A restart closes a missed end at its recorded time and an unknown run at boot", () => {
  expect(mergeTurns([open], { a: { ...running, state: "ended", endedAt: 2000 } }, 4000)).toEqual([
    mine,
  ]);
  expect(mergeTurns([], { a: running }, 1500)).toEqual([{ ...open, from: 1100 }]);
  expect(mergeTurns([open], {}, 4000)).toEqual([{ ...mine, to: 4000 }]);
});
// witness: apps/server/src/zerops/computer/turnsAsked.ts | matches.find → matches.slice(0, 1).find
it("YC-TA-8: A second turn can refuse a command even after both overlapping turns end", () => {
  const overlap = { ...other, from: 1500 };
  expect(askedNow([mine, overlap], [1600], "one", 3500).theirs).toBe(false);
  expect(askedNow([open, { ...overlap, to: null }], [1100], "one", 1700)).toEqual(no("task"));
  expect(askedNow([mine, overlap], [1400], "one", 3500)).toEqual(yes);
});
// witness: apps/server/src/zerops/computer/turnsAsked.ts | person.trim() === "" → person === " "
it("YC-TA-9: Missing or broken records and an empty identity grant nothing", () => {
  expect(askedNow("unreadable", [1000], "one", 1300)).toEqual(no("other"));
  expect(askedNow([], [1000], "one", 1300)).toEqual(no("other"));
  expect(askedNow(decodeTurns(JSON.stringify([mine, {}])), [1000], "one", 1300)).toEqual(
    no("other"),
  );
  expect(askedNow([{ ...mine, for: "" }], [1000], "", 1300).theirs).toBe(false);
});
// witness: apps/server/src/zerops/computer/turnsAsked.ts | if (end < turn.from) → if (end < 0)
it("YC-TA-10: A requeue closes one attempt and its late end leaves the next open", () => {
  const closed = mergeTurns([open], { a: { ...running, state: "queued", startedAt: null } }, 2000);
  const next = mergeTurns(closed, { a: { ...running, state: "sending", startedAt: null } }, 3000, {
    openings: [
      {
        run: "a",
        from: 3000,
      },
    ],
  });
  expect(mergeTurns(next, { a: { ...running, state: "ended", endedAt: 2000 } }, 3500)).toEqual([
    mine,
    { ...open, from: 3000 },
  ]);
});
// witness: apps/server/src/zerops/computer/turnsAsked.ts | return "schedule" → return "person"
it.effect(
  "YC-TA-11: The engine records the person's send and end and the schedule that fires after the session closes",
  () =>
    Effect.gen(function* () {
      const recorded = yield* Queue.unbounded<void>();
      const firstSend = yield* Deferred.make<void>();
      const world = yield* makeEngineWorld({
        driver: "claudeAgent",
        turnsAsked: (dir) =>
          makeTurnsAsked(dir).pipe(
            Effect.provide(NodeServices.layer),
            Effect.map((writer) => ({
              ...writer,
              send: (...args) =>
                writer.send(...args).pipe(Effect.tap(() => Deferred.succeed(firstSend, undefined))),
              changed: (...args) =>
                writer.changed(...args).pipe(Effect.tap(() => Queue.offer(recorded, undefined))),
            })),
          ),
      });
      yield* world.boot;
      yield* (yield* world.engine).assignAgent(mate, {
        instanceId: ProviderInstanceId.make("claudeAgent"),
        driver: "claudeAgent",
        model: "test-model",
        profile: { kind: "mate" },
      });
      const file = readTurnsAsked(world.dir, mate).pipe(Effect.provide(NodeServices.layer));
      const read = Effect.andThen(Queue.take(recorded), file);
      world.provider.options.slowSendMs = 500;
      yield* world.tell({ _tag: "Send", text: "Check again later" });
      const first = { run: "mate/r/1", from: 0, to: null, for: "ana", why: "person" };
      yield* Deferred.await(firstSend);
      expect(yield* file).toEqual([first]);
      yield* world.settle;
      yield* world.advance(500);
      expect(yield* read).toEqual([first]);
      world.provider.options.slowSendMs = undefined;
      yield* world.agent((agent, thread) =>
        agent.cronCreate(thread, "* * * * *", "Check again", false),
      );
      yield* world.advance(500);
      yield* world.agent((agent, thread) => agent.end(thread, { state: "completed" }));
      const ended = { ...first, to: 1000 };
      expect(yield* read).toEqual([ended]);
      yield* world.agent((agent, thread) => agent.crash(thread));
      yield* Queue.take(recorded);
      yield* world.advance(59000);
      const scheduled = { run: "mate/r/2", from: 60000, to: null, for: null, why: "schedule" };
      expect(yield* read).toEqual([ended, scheduled]);
      yield* world.agent((agent, thread) => agent.end(thread, { state: "completed" }));
      expect(yield* read).toEqual([ended, { ...scheduled, to: 60000 }]);
      yield* world.advance(1000);
      yield* world.agent((agent, thread) =>
        agent.emit("turn.started", thread, {
          turnId: "background",
          createdAt: "1970-01-01T00:01:00.100Z",
          raw: { source: "claude.sdk.message", method: "claude/synthetic-turn-start", payload: {} },
        }),
      );
      expect(yield* read).toContainEqual({
        run: "mate/r/3",
        from: 60100,
        to: null,
        for: null,
        why: "self",
      });
    }),
);

// witness: apps/server/src/mateServing.ts | starting || asker === askedBy → asker === askedBy
it.effect(
  "YC-SERVING-END: Only a turn woken by the person's finished work restores their name in the serving file; breaks: a background ask claims a person's computer",
  () =>
    Effect.gen(function* () {
      const { world, file, changed } = yield* servingWorld();
      yield* world.tell({ _tag: "Send", text: "Check" });
      yield* changed;
      expect(yield* file).toBe("\n\nana");
      const job = yield* world.agent((agent, thread) => agent.startWork(thread));
      yield* world.agent((agent, thread) => agent.end(thread, { state: "completed" }));
      yield* changed;
      expect(yield* file).toBe("");
      yield* world.agent((agent, thread) => agent.endWork(thread, job));
      yield* world.agent((agent, thread) => agent.selfTurn(thread));
      yield* changed;
      expect(yield* file).toBe("\n\nana");
      yield* world.agent((agent, thread) => agent.end(thread, { state: "completed" }));
      yield* changed;
      yield* world.agent((agent, thread) => agent.selfTurn(thread));
      yield* changed;
      expect(yield* file).toBe("");
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/engine/effects/providerSteer.ts | yield* conversations.afterCommit(row.conversationId); → yield* Effect.void;
it.effect(
  "YC-SERVING-STEER: A colleague's steer waits for the file to lose the asker even when the worker is awake; breaks: the agent sends an ask for the first person",
  () =>
    Effect.gen(function* () {
      const held = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      let hold = false;
      const { world, file, changed } = yield* servingWorld(
        Effect.suspend(() =>
          hold
            ? Effect.andThen(Deferred.succeed(held, undefined), Deferred.await(release))
            : Effect.void,
        ),
      );
      yield* world.tell(
        {
          _tag: "Send",
          text: "Check",
          from: {
            kind: "mate",
            message: {
              kind: "ask",
              id: "ask",
              from: { projectId: "p", projectName: "Project", mateName: "Peer" },
            },
          },
        },
        {
          kind: "mate",
          messageId: "ask",
          ownerUserId: "owner",
          askedBy: "one",
        },
      );
      yield* changed;
      yield* world.settle;
      expect(yield* file).toBe("ask\nask\none");
      hold = true;
      const steer = yield* world
        .tell(
          { _tag: "Steer", runId: RunId.make("mate/r/1"), text: "Check this too" },
          { kind: "person", subject: "zerops-user:two" },
        )
        .pipe(Effect.forkChild);
      yield* Deferred.await(held);
      yield* world.within(Effect.flatMap(EngineSignals, (signals) => signals.effects.ring));
      yield* world.settle;
      const beforeRewrite = world.provider.sends.length;
      yield* Deferred.succeed(release, undefined);
      expect(beforeRewrite).toBe(1);
      yield* Fiber.join(steer);
      expect(yield* file).toBe("ask\nask");
      expect(world.provider.sends).toHaveLength(2);
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | restricted || mixed ? null : run.askedBy → run.askedBy
it.effect(
  "YC-SERVING-FILED: A separate turn during a send has no asker and the message's own turn has its sender",
  () =>
    Effect.gen(function* () {
      const { world, file, changed, sent } = yield* servingWorld();
      yield* world.tell({ _tag: "Send", text: "First" });
      yield* sent;
      yield* changed;
      yield* world.agent((agent, thread) => agent.end(thread, { state: "completed" }));
      yield* changed;
      world.provider.options.slowSendMs = 500;
      yield* world.tell({ _tag: "Send", text: "Second" });
      yield* sent;
      yield* world.settle;
      yield* world.advance(100);
      yield* world.agent((agent, thread) =>
        agent.emit("turn.started", thread, {
          turnId: "background",
          createdAt: "1970-01-01T00:00:00.100Z",
          raw: { source: "claude.sdk.message", method: "claude/synthetic-turn-start", payload: {} },
        }),
      );
      yield* changed;
      expect(yield* file).toBe("");
      const turns = readTurnsAsked(world.dir, mate);
      expect(askedNow(yield* turns, [100], "ana", 100)).toEqual(no("self"));
      yield* world.advance(100);
      yield* world.agent((agent, thread) =>
        agent.emit("turn.completed", thread, {
          turnId: "background",
          payload: { state: "completed" },
        }),
      );
      yield* changed;
      yield* world.advance(300);
      yield* changed;
      expect(yield* file).toBe("\n\nana");
      expect(askedNow(yield* turns, [500], "ana", 500)).toEqual(yes);
    }).pipe(Effect.provide(NodeServices.layer)),
);

const helpers = [{ run: "a", at: 1500 }];
const ended = { ...running, state: "ended", endedAt: 2000 } as const;

// witness: apps/server/src/zerops/computer/turnsAsked.ts | helperEnds.includes(turn.run) → false
it("YC-HELPER-END: A colleague's helper keeps its commands after it ends and leaves later ones to the owner", () => {
  const runs = { a: ended, b: { ...running, id: "b", askedBy: "two", startedAt: 2100 } };
  const live = mergeTurns([open], runs, 2200, { helpers });
  expect(askedNow(live, [2200], "two", 2200)).toEqual(no("helper"));
  const done = mergeTurns(live, runs, 2500, { helperEnds: ["a"] });
  expect(askedNow(done, [2200], "two", 2600)).toEqual(no("person"));
  expect(askedNow(done, [2500], "two", 2600)).toEqual(yes);
});

// witness: apps/server/src/zerops/computer/turnsAsked.ts | turn.from <= helper.at → turn.from > helper.at
it("YC-HELPER-OWN: A person's helper may work between turns and during their next turn, without holding a later filed turn open", () => {
  const filed = { ...open, from: 2100, why: "self", for: null } as const;
  const live = mergeTurns([open, filed], { a: ended }, 2200, { helpers, filedEnds: ["a"] });
  expect(askedNow(live, [2250], "one", 2300)).toEqual(yes);
  const next = mergeTurns(live, { a: ended, b: { ...running, id: "b", startedAt: 2400 } }, 2500, {
    helpers,
  });
  expect(askedNow(next, [2450, 2250], "one", 2500)).toEqual(yes);
  expect(
    mergeTurns([filed], { a: ended }, 2400, {
      helpers: [{ run: "a", at: 2150 }],
      filedEnds: ["a"],
    }),
  ).toEqual([filed]);
});

// witness: apps/server/src/zerops/computer/turnsAsked.ts | helper.run === turn.run → helper.run === run?.id
it("YC-HELPER-TRIM: An unnamed helper still blocks work when the engine drops its run", () => {
  const unknown = { ...open, for: null, why: "unknown" } as const;
  expect(mergeTurns([unknown], {}, 2400, { helpers })).toEqual([unknown]);
  expect(mergeTurns([], {}, 2400, { helpers })).toEqual([{ ...unknown, from: 2400 }]);
});

// witness: apps/server/src/zerops/computer/turnsAsked.ts | if (boot) → if (boot && !run)
it("YC-HELPER-BOOT: A restart closes every open turn even if the run still looks live", () => {
  expect(mergeTurns([open], { a: ended }, 2600, { boot: true })).toEqual([mine]);
  expect(mergeTurns([open], { a: running }, 2600, { helpers, boot: true })).toEqual([
    { ...mine, to: 2600 },
  ]);
});

// witness: apps/server/src/zerops/computer/turnsAsked.ts | otherOpen(next, current.askedBy) → undefined
it.effect(
  "YC-HELPER-SERVE: A schedule's helper keeps the serving file unnamed through send and start until a fresh turn after its end",
  () =>
    Effect.gen(function* () {
      const { world, file, changed, sent } = yield* servingWorld();
      yield* world.tell({ _tag: "Send", text: "Check later" });
      yield* sent;
      yield* changed;
      yield* world.agent((agent, thread) => agent.cronCreate(thread, "* * * * *", "Check", false));
      yield* world.agent((agent, thread) => agent.end(thread, { state: "completed" }));
      yield* changed;
      yield* world.agent((agent, thread) => agent.crash(thread));
      yield* changed;
      yield* world.advance(60000);
      yield* sent;
      yield* changed;
      yield* world.agent((agent, thread) =>
        agent.emit("task.started", thread, {
          payload: { taskId: "review", agentKind: "agent", description: "Review" },
        }),
      );
      yield* changed;
      yield* world.advance(100);
      yield* world.agent((agent, thread) => agent.end(thread, { state: "completed" }));
      yield* changed;
      world.provider.options.slowSendMs = 500;
      yield* world.tell({ _tag: "Send", text: "Next" });
      yield* sent;
      yield* world.settle;
      expect(yield* file).toBe("");
      yield* world.advance(500);
      yield* changed;
      expect(yield* file).toBe("");
      yield* world.agent((agent, thread) => agent.endWork(thread, "review"));
      yield* changed;
      expect(yield* file).toBe("");
      expect(yield* readTurnsAsked(world.dir, mate)).toContainEqual(
        expect.objectContaining({ why: "schedule", to: 60600 }),
      );
      yield* world.agent((agent, thread) => agent.end(thread, { state: "completed" }));
      yield* changed;
      world.provider.options.slowSendMs = undefined;
      yield* world.tell({ _tag: "Send", text: "Again" });
      yield* changed;
      expect(yield* file).toBe("\n\nana");
    }).pipe(Effect.provide(NodeServices.layer)),
);
