import { expect, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import { Conversations } from "../../engine/Conversations.ts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Fiber from "effect/Fiber";
import { EngineSignals } from "../../engine/EngineSignals.ts";
import { providerThreadOf } from "../../engine/pump/TurnPump.ts";
import { writeServing, servingFileOf, retainServingAsker } from "../../mateServing.ts";
import * as Deferred from "effect/Deferred";
import * as Queue from "effect/Queue";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ItemId, ProviderInstanceId, RunId, SessionId, TurnHandle } from "@t3tools/contracts";
import { makeEngineWorld, mate } from "../../engine/testing/pump/engineWorld.ts";
import {
  askedNow,
  turnsPath,
  mergeTurns,
  decodeTurns,
  makeTurnsAsked,
  readTurnsAsked,
} from "./turnsAsked.ts";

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

const servingWorld = (beforeRewrite = Effect.void) =>
  Effect.gen(function* () {
    const sent = yield* Queue.unbounded<void>();
    const changed = yield* Queue.unbounded<void>();
    const world = yield* makeEngineWorld({
      driver: "claudeAgent",
      turnsAsked: (dir) =>
        makeTurnsAsked(dir).pipe(
          Effect.provide(NodeServices.layer),
          Effect.map((writer) => ({
            ...writer,
            send: (...args) =>
              writer.send(...args).pipe(Effect.tap(() => Queue.offer(sent, undefined))),
            changed: (...args) =>
              writer.changed(...args).pipe(Effect.tap(() => Queue.offer(changed, undefined))),
          })),
        ),
      serving: (dir) => ({
        tell: ({ thread, ...served }) =>
          writeServing(dir, thread, served).pipe(Effect.provide(NodeServices.layer)),
        retain: (id, generation, asker, starting) =>
          Effect.gen(function* () {
            yield* beforeRewrite;
            yield* retainServingAsker(dir, providerThreadOf(id, generation), asker, starting);
          }).pipe(Effect.provide(NodeServices.layer)),
      }),
    });
    yield* world.boot;
    yield* (yield* world.engine).assignAgent(mate, {
      instanceId: ProviderInstanceId.make("claudeAgent"),
      driver: "claudeAgent",
      model: "test-model",
      profile: { kind: "mate" },
    });
    const fs = yield* FileSystem.FileSystem;
    const file = fs.readFileString(servingFileOf(world.dir, world.thread));
    return { world, file, sent: Queue.take(sent), changed: Queue.take(changed) };
  });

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

const helperWorld = Effect.gen(function* () {
  let words = 0;
  const { world, sent } = yield* servingWorld();
  const fs = yield* FileSystem.FileSystem;
  const committed = Effect.suspend(() =>
    world.within(Effect.flatMap(Conversations, (actors) => actors.afterCommit(mate))),
  );
  const started = Effect.gen(function* () {
    yield* sent;
    yield* world.settle;
    yield* committed;
  });
  const owner = Effect.gen(function* () {
    yield* world.advance(10);
    yield* world.tell({ _tag: "Send", text: "Check" });
    yield* started;
  });
  const schedule = Effect.gen(function* () {
    const dueAt = (yield* Clock.currentTimeMillis) + 10;
    yield* world.tell({
      _tag: "ArmWake",
      kind: "agent-schedule",
      key: "check",
      dueAt,
      text: "Check",
    });
    yield* world.advance(10);
    yield* started;
  });
  const end = Effect.gen(function* () {
    yield* world.advance(10);
    yield* world.agent((agent, thread) => agent.end(thread, { state: "completed" }));
    yield* committed;
  });
  const task = (status: "running" | "idle" | "completed", taskId = "review") =>
    Effect.gen(function* () {
      yield* world.advance(10);
      yield* world.agent((agent, thread) =>
        agent.emit(
          status === "running"
            ? "task.started"
            : status === "idle"
              ? "task.updated"
              : "task.completed",
          thread,
          {
            payload: { taskId, status, agentKind: "agent", description: "Review" },
          },
        ),
      );
      yield* committed;
    });
  /** Words the Mate, or the helper named, sends to a helper with a tool of its agent. */
  const hand = (by?: string, data: unknown = { toolName: "SendMessage", input: {} }) =>
    Effect.gen(function* () {
      yield* world.advance(10);
      yield* world.agent((agent, thread) =>
        agent.emit("item.started", thread, {
          itemId: `words-${words++}`,
          payload: {
            itemType: "dynamic_tool_call",
            status: "inProgress",
            data,
            ...(by === undefined ? {} : { agentId: by }),
          },
        }),
      );
      yield* committed;
    });
  const turns = readTurnsAsked(world.dir, mate);
  const check = (allowed: boolean) =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      expect(askedNow(yield* turns, [now], "ana", now)).toEqual(allowed ? yes : no("helper"));
      const thread = providerThreadOf(mate, (yield* readState).threadGeneration);
      expect(yield* fs.readFileString(servingFileOf(world.dir, thread))).toBe(
        allowed ? "\n\nana" : "",
      );
    });
  const next = Effect.gen(function* () {
    yield* owner;
    yield* check(true);
  });
  const readState = Effect.suspend(() =>
    world.within(Effect.flatMap(Conversations, (actors) => actors.state(mate))),
  );
  const close = (how: "stop" | "exit" | "restart" | "replace") =>
    Effect.gen(function* () {
      yield* world.advance(10);
      const previous = (yield* readState).session?.id;
      if (how === "restart") {
        yield* world.kill;
        yield* world.boot;
      } else if (how === "exit") yield* world.agent((agent, thread) => agent.crash(thread));
      else if (how === "stop") yield* world.tell({ _tag: "Stop" });
      else {
        yield* world.tell({ _tag: "RotateSession", reason: "context", fresh: true, seed: null });
        yield* next;
      }
      yield* committed;
      const state = yield* readState;
      expect(previous).toBeDefined();
      expect(state.session?.id, how).not.toBe(previous);
      expect(yield* turns, how).not.toContainEqual(
        expect.objectContaining({ run: "mate/r/1", to: null }),
      );
      if (how === "replace") return;
      if (state.activeRunId) yield* end;
      yield* next;
    });
  const completed = Effect.gen(function* () {
    yield* task("running");
    yield* world.agent((agent, thread) =>
      agent.emit("task.started", thread, {
        payload: {
          taskId: "shell",
          taskType: "local_bash",
          agentId: "review",
          description: "Build",
        },
      }),
    );
    yield* task("completed");
    yield* world.agent((agent, thread) => agent.endWork(thread, "shell"));
    yield* end;
  });
  return {
    world,
    committed,
    hand,
    owner,
    schedule,
    task,
    end,
    check,
    next,
    turns,
    close,
    completed,
    readState,
  };
});

// witness: apps/server/src/engine/domain/decide.send.ts | if (answers === undefined) return stopWork(b); → if (answers === undefined) return;
it.effect(
  "YC-HELPER-STOP: Stop after the answer releases the computer even when a schedule's helper hangs",
  () =>
    Effect.gen(function* () {
      const h = yield* helperWorld;
      yield* h.schedule;
      yield* h.task("running");
      yield* h.end;
      yield* h.owner;
      yield* h.end;
      expect(yield* h.turns).toContainEqual(expect.objectContaining({ why: "schedule", to: null }));
      yield* h.close("stop");
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/engine/domain/decide.restart.ts | sessionClosed(b, b.state.session.id, stopped ? "stop" : "restart"); → if (stopped) sessionClosed(b, b.state.session.id, "stop");
it.effect(
  "YC-HELPER-LOST: Restart, process exit and session replacement release the computer without a helper report",
  () =>
    Effect.gen(function* () {
      for (const how of ["restart", "exit", "replace"] as const) {
        const h = yield* helperWorld;
        yield* h.schedule;
        yield* h.task("running");
        yield* h.end;
        yield* h.owner;
        yield* h.end;
        yield* h.close(how);
      }
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | active.askedBy === source.askedBy → true
it.effect(
  "YC-HELPER-IDLE: A schedule takes up the owner's resting helper until it rests again",
  () =>
    Effect.gen(function* () {
      const h = yield* helperWorld;
      yield* h.owner;
      yield* h.task("running");
      yield* h.task("idle");
      yield* h.end;
      yield* h.schedule;
      yield* h.task("running");
      yield* h.end;
      yield* h.owner;
      yield* h.check(false);
      expect(yield* h.turns).toContainEqual(
        expect.objectContaining({ run: "mate/r/1", for: null, why: "schedule", to: null }),
      );
      yield* h.task("idle");
      yield* h.end;
      yield* h.next;
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | active.askedBy === source.askedBy → false
it.effect("YC-HELPER-AGAIN: The owner's next turn can put their resting helper to work", () =>
  Effect.gen(function* () {
    const h = yield* helperWorld;
    yield* h.owner;
    yield* h.task("running");
    yield* h.task("idle");
    yield* h.end;
    yield* h.owner;
    yield* h.task("running");
    yield* h.check(true);
    expect(yield* h.turns).toContainEqual(
      expect.objectContaining({ run: "mate/r/1", for: "ana", to: null }),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | if (!mixed && represented(run) && source && active === source) continue; → if (source) continue;
it.effect("YC-HELPER-SCHEDULE: The owner's turn cannot claim a schedule's resting helper", () =>
  Effect.gen(function* () {
    const h = yield* helperWorld;
    yield* h.schedule;
    yield* h.task("running");
    yield* h.task("idle");
    yield* h.end;
    yield* h.owner;
    yield* h.task("running");
    yield* h.check(false);
  }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | if (!represented(helper.run) && → if (!represented(helper.run) && !runs[helper.run] &&
it.effect(
  "YC-HELPER-READ: A lost turn cannot give a running helper the next person's computer",
  () =>
    Effect.gen(function* () {
      const h = yield* helperWorld;
      yield* h.owner;
      yield* h.task("running");
      yield* (yield* FileSystem.FileSystem).writeFileString(turnsPath(h.world.dir, mate), "{");
      yield* h.end;
      h.world.provider.options.slowSendMs = 100;
      yield* h.owner;
      yield* h.check(false);
      yield* h.world.advance(100);
      yield* h.check(false);
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/engine/Conversations.ts | closedByKey(state, signal.work)?.runId → undefined
it.effect(
  "YC-HELPER-WOKEN: A completed helper that wakes after its shell ends blocks only other people's work until it ends",
  () =>
    Effect.gen(function* () {
      for (const own of [false, true]) {
        const h = yield* helperWorld;
        yield* own ? h.owner : h.schedule;
        yield* h.completed;
        if (!own) yield* h.owner;
        yield* h.task("running");
        if (own) yield* h.owner;
        yield* h.check(own);
        expect(yield* h.turns).toContainEqual(
          expect.objectContaining({ run: "mate/r/1", to: null, for: own ? "ana" : null }),
        );
        yield* h.task("completed");
        yield* h.end;
        yield* h.next;
      }
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/engine/domain/decide.send.ts | b.envelope.wokenHelper === true || → b.envelope.wokenHelper === false ||
it.effect(
  "YC-HELPER-WOKEN-END: Stop and process exit end a helper that woke after completion",
  () =>
    Effect.gen(function* () {
      for (const how of ["stop", "exit", "restart"] as const) {
        const h = yield* helperWorld;
        yield* h.schedule;
        yield* h.completed;
        yield* h.owner;
        yield* h.task("running");
        yield* h.end;
        expect(yield* h.turns).toContainEqual(
          expect.objectContaining({ run: "mate/r/1", to: null }),
        );
        yield* h.close(how);
      }
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | !filed || turn.from <= helper.at → turn.from <= helper.at
it.effect(
  "YC-HELPER-PAIR: A schedule's use of one helper counts until its last sibling rests",
  () =>
    Effect.gen(function* () {
      const h = yield* helperWorld;
      yield* h.owner;
      yield* h.task("running", "other");
      yield* h.task("running");
      yield* h.task("idle");
      yield* h.end;
      yield* h.schedule;
      yield* h.task("running");
      yield* h.task("idle");
      yield* h.end;
      yield* h.owner;
      yield* h.check(false);
      yield* h.task("idle", "other");
      yield* h.end;
      yield* h.next;
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/engine/Conversations.ts | && command.sessionId === state.session?.id → && state.session !== null
it.effect(
  "YC-HELPER-UNKNOWN: A helper whose original turn is gone gets no computer and ends by its own key",
  () =>
    Effect.gen(function* () {
      const h = yield* helperWorld;
      yield* h.owner;
      const sessionId = (yield* h.readState).session!.id;
      const report = (status: "running" | "idle", session = sessionId) =>
        h.world.tell({
          _tag: "ProviderSignals",
          sessionId: session,
          signals: [
            {
              kind: "work-upserted",
              workKind: "helper",
              work: "review",
              origin: TurnHandle.make("forgotten"),
              status,
            },
          ],
        });
      yield* report("running");
      yield* h.check(false);
      yield* report("idle", SessionId.make("old-session"));
      yield* h.check(false);
      yield* report("idle");
      yield* h.end;
      yield* h.next;
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/engine/Conversations.ts | active = run?.id ?? null; → active = null;
it.effect(
  "YC-HELPER-BATCH: A schedule still owns a helper it wakes in the same report as its turn ends",
  () =>
    Effect.gen(function* () {
      const h = yield* helperWorld;
      yield* h.owner;
      yield* h.task("running");
      yield* h.task("idle");
      yield* h.end;
      yield* h.schedule;
      const state = yield* h.readState;
      const work = Object.values(state.items).find((item) => item.body.kind === "work")!.key!;
      const turn = state.runs[state.activeRunId!]!.turn!;
      yield* h.world.tell({
        _tag: "ProviderSignals",
        sessionId: state.session!.id,
        signals: [
          { kind: "work-upserted", workKind: "helper", work, origin: "unknown", status: "running" },
          { kind: "turn-ended", turn, outcome: { kind: "completed" }, source: "agent" },
        ],
      });
      expect(yield* h.turns).toContainEqual(
        expect.objectContaining({ run: "mate/r/1", for: null, why: "schedule", to: null }),
      );
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | if (own && own.for !== null && own.for !== givenFor) give(run, null); → void own;
it.effect(
  "YC-HELPER-HANDED: Work handed to a helper already at work leaves it nobody's until it rests, unless its own person hands it",
  () =>
    Effect.gen(function* () {
      const calls = [
        undefined,
        { item: { type: "collabAgentToolCall", tool: "sendInput" } },
        "interacted",
      ] as const;
      for (const data of calls) {
        const h = yield* helperWorld;
        yield* h.owner;
        yield* h.task("running");
        yield* h.end;
        yield* h.schedule;
        if (data === "interacted") {
          yield* h.world.agent((agent, thread) =>
            agent.emit("task.updated", thread, { payload: { taskId: "review", handed: true } }),
          );
          yield* h.committed;
        } else yield* h.hand(undefined, data);
        yield* h.end;
        yield* h.owner;
        yield* h.check(false);
        yield* h.hand();
        yield* h.check(false);
        yield* h.task("idle");
        yield* h.end;
        yield* h.next;
      }
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | for: restricted || mixed ? null → for: restricted ? null
it.effect(
  "YC-HELPER-RESULT: The turn a helper's result opens is nobody's once somebody else's words reached that helper, and its person's otherwise",
  () =>
    Effect.gen(function* () {
      for (const reached of [true, false]) {
        const h = yield* helperWorld;
        yield* h.owner;
        yield* h.task("running");
        yield* h.end;
        yield* h.schedule;
        if (reached) yield* h.hand();
        yield* h.end;
        yield* h.task("completed");
        yield* h.world.advance(10);
        yield* h.world.agent((agent, thread) =>
          agent.emit("turn.started", thread, {
            turnId: "background",
            raw: {
              source: "claude.sdk.message",
              method: "claude/synthetic-turn-start",
              payload: {},
            },
          }),
        );
        yield* h.committed;
        expect(yield* h.turns).toContainEqual(
          expect.objectContaining({ to: null, why: "self", for: reached ? null : "ana" }),
        );
      }
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | return open.every((turn) => turn.for === person) ? person : null; → return person;
it.effect(
  "YC-WORKSFOR: The Mate works for a person only while every open turn is theirs, a helper's among them",
  () =>
    Effect.gen(function* () {
      const h = yield* helperWorld;
      const worksFor = (yield* h.world.engine).worksFor(mate);
      expect(yield* worksFor).toBeNull();
      yield* h.owner;
      yield* h.task("running");
      expect(yield* worksFor).toBe("ana");
      yield* h.end;
      yield* h.schedule;
      expect(yield* worksFor).toBeNull();
      yield* h.task("completed");
      yield* h.task("running", "second");
      yield* h.end;
      yield* h.owner;
      expect(yield* worksFor).toBeNull();
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | own.for !== givenFor) give(run, null); → own.for !== undefined) give(run, null);
it.effect("YC-HELPER-HANDED-OWN: The owner's words to their working helper keep it theirs", () =>
  Effect.gen(function* () {
    const h = yield* helperWorld;
    yield* h.owner;
    yield* h.task("running");
    yield* h.end;
    yield* h.owner;
    yield* h.hand();
    yield* h.check(true);
  }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | : giver?.for; → : active?.askedBy;
it.effect(
  "YC-HELPER-GIVER: A schedule's helper cannot make another one the owner's while the owner's turn is open",
  () =>
    Effect.gen(function* () {
      const h = yield* helperWorld;
      yield* h.owner;
      yield* h.task("running", "stranger");
      yield* h.task("idle", "stranger");
      yield* h.end;
      yield* h.schedule;
      yield* h.task("running", "stranger");
      yield* h.end;
      yield* h.owner;
      yield* h.task("running");
      yield* h.hand("stranger");
      yield* h.task("idle", "stranger");
      yield* h.end;
      yield* h.owner;
      yield* h.check(false);
      yield* h.task("idle");
      yield* h.end;
      yield* h.next;
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | if (by !== undefined && !to.woken) { → if (by !== undefined && to === null) {
it.effect(
  "YC-HELPER-NESTED: A helper's own helper works for its asker, whatever turn is open",
  () =>
    Effect.gen(function* () {
      const h = yield* helperWorld;
      yield* h.owner;
      yield* h.task("running");
      yield* h.end;
      yield* h.schedule;
      yield* h.world.agent((agent, thread) =>
        agent.emit("task.started", thread, {
          payload: {
            taskId: "nested",
            agentKind: "agent",
            agentId: "review",
            description: "Look",
          },
        }),
      );
      yield* h.committed;
      yield* h.end;
      yield* h.owner;
      yield* h.check(true);
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | to.woken && beside.some → !to && beside.some
it.effect(
  "YC-HELPER-WOKEN-BESIDE: A helper that wakes beside other work's helper is nobody's until it ends",
  () =>
    Effect.gen(function* () {
      const h = yield* helperWorld;
      yield* h.owner;
      yield* h.completed;
      yield* h.schedule;
      yield* h.task("running", "stranger");
      yield* h.end;
      yield* h.task("running");
      yield* h.task("idle", "stranger");
      yield* h.owner;
      yield* h.check(false);
      yield* h.task("completed");
      yield* h.end;
      yield* h.next;
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/turnsAsked.ts | retain(next ? openFor(next) : null) → retain(next && state.activeRunId ? openFor(next) : null)
it.effect("YC-HELPER-SERVE-OWN: A person's helper keeps their name after its turn", () =>
  Effect.gen(function* () {
    const h = yield* helperWorld;
    yield* h.owner;
    yield* h.task("running");
    yield* h.end;
    yield* h.check(true);
  }).pipe(Effect.provide(NodeServices.layer)),
);
