import { expect, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import { Conversations } from "../../engine/Conversations.ts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { providerThreadOf } from "../../engine/pump/TurnPump.ts";
import { servingFileOf } from "../../mateServing.ts";
import * as TestClock from "effect/testing/TestClock";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { SessionId, TurnHandle } from "@t3tools/contracts";
import { mate } from "../../engine/testing/pump/engineWorld.ts";
import { askedNow, turnsPath, readTurnsAsked } from "./turnsAsked.ts";
import { servingWorld } from "./testing/servingWorld.ts";

const yes = { theirs: true };
const no = (why: string) => ({ theirs: false, why });

const helperWorld = Effect.gen(function* () {
  let words = 0;
  const { world, sent } = yield* servingWorld();
  const fs = yield* FileSystem.FileSystem;
  // A step's files are written for real, so what follows it can still be on its way when the clock
  // settles: the record is at rest once a round commits nothing more and no turn is about to open.
  const opening = Effect.gen(function* () {
    if (world.provider.options.slowSendMs !== undefined) return false;
    const { activeRunId, runs } = yield* readState;
    return activeRunId === null
      ? Object.values(runs).some((run) => run.state === "queued")
      : runs[activeRunId]?.state !== "running";
  });
  /** Goes on, in real time too, until `done` holds; the case's own check then names what never came. */
  const until = <E, R>(done: Effect.Effect<boolean, E, R>) =>
    Effect.gen(function* () {
      for (let i = 0; i < 200 && !(yield* done); i++) {
        yield* world.settle;
        yield* world.within(Effect.flatMap(Conversations, (actors) => actors.afterCommit(mate)));
        yield* TestClock.withLive(Effect.sleep(5));
      }
    });
  const committed = Effect.suspend(() => {
    let seq = -1;
    return until(
      Effect.gen(function* () {
        const { headSeq } = yield* readState;
        const rests = headSeq === seq && !(yield* opening);
        seq = headSeq;
        return rests;
      }),
    );
  });
  const started = Effect.andThen(sent, committed);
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
    const open = (yield* readState).activeRunId;
    yield* world.agent((agent, thread) => agent.end(thread, { state: "completed" }));
    yield* until(Effect.map(readState, ({ activeRunId }) => open === null || activeRunId !== open));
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
      yield* until(Effect.map(readState, ({ session }) => session?.id !== previous));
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

// witness: apps/server/src/engine/domain/decide.send.ts | b.envelope?.wokenHelper === true || → b.envelope?.wokenHelper === false ||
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
