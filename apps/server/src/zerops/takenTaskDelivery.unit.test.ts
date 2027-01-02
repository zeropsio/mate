import { assert, expect, it } from "@effect/vitest";
import {
  CommandId,
  runId,
  MATE_ENGINE_PROTOCOLS,
  ProviderInstanceId,
  ServerSettingsError,
  ZeropsUserId,
  zeropsSubjectOf,
  type ConversationAgent,
  type CrewTakeRefused,
  type TaskHeldByCrew,
} from "@t3tools/contracts";
import { KeyLinkDown, type TaskStopAckUp, type TaskStopDown } from "@t3tools/shared/mateLink";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as SqlClient from "effect/sql/SqlClient";

import * as ServerConfig from "../config.ts";
import { MateEngine } from "../engine/MateEngine.ts";
import { memorySignInStore, ZeropsSignIns } from "./zeropsSignIns.ts";
import { RunRefused, TakenTasks, type TakenStanding } from "../engine/ports.ts";
import { conversationRowOf } from "../engine/read/conversationRow.ts";
import { makeEngineWorld, mate } from "../engine/testing/pump/engineWorld.ts";
import { serverMessagePictures } from "./engineAdapters.ts";
import { hqConflict } from "./testing/hqRefusals.ts";
import { memoryLinkValues, ZeropsLinkValues } from "./ZeropsLinkValues.ts";
import { ZeropsMateOwner, make as makeOwner } from "./ZeropsMateOwner.ts";
import { resolveZeropsEnvironment } from "./ZeropsEnvironment.ts";
import { snapshotOnlyReader, ZeropsMateKey } from "./ZeropsMateKey.ts";
import { make as makeTakenTasks, makeTakenTaskDelivery } from "./ZeropsTakenTasks.ts";

const pictureId = "9e8d7c6b-5a49-4382-b1a0-f9e8d7c6b5a4";
const appId = "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b";
const brief = "Fit the menu to the picture.";
const frame = Schema.decodeUnknownSync(KeyLinkDown)({
  type: "task",
  taken: true,
  task: {
    id: "board-7",
    source: { kind: "board", putBy: "ben", title: "Fit the menu" },
    body: `${brief}\n![Menu](/api/apps/${appId}/tasks/attachments/${pictureId})`,
  },
});
assert(frame.type === "task" && frame.taken === true);
const task = frame.task;
const stopFrame = {
  type: "task-stop",
  taskId: task.id,
  reason: "Released",
  requeued: true,
} satisfies TaskStopDown;

const noCrews = Effect.succeed(new Map<string, TaskHeldByCrew>());
const noCrewToLetGo = () => Effect.succeed(true);

const agent: ConversationAgent = {
  instanceId: ProviderInstanceId.make("codex"),
  driver: "codex",
  model: "test-model",
  profile: { kind: "mate" },
};

/** The Mate's calls about its taken tasks, on a project whose HQ is `answer`. */
const tasksAtHq = (answer: (request: HttpClientRequest.HttpClientRequest) => Response) =>
  Effect.flatMap(ServerConfig.ServerConfig, (base) =>
    makeTakenTasks.pipe(
      Effect.provideService(ZeropsMateKey, snapshotOnlyReader("key")),
      Effect.provideService(
        ServerConfig.ServerConfig,
        ServerConfig.make({
          ...base,
          zerops: resolveZeropsEnvironment({
            projectId: "this-mate",
            hqOrigin: "https://hq.test",
            apiHost: undefined,
          }),
        }),
      ),
      Effect.provideService(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.sync(() => HttpClientResponse.fromWeb(request, answer(request))),
        ),
      ),
    ),
  );

const inMate = Effect.gen(function* () {
  const signIns = yield* memorySignInStore();
  const login = { signedOut: false, expired: false };
  const world = yield* makeEngineWorld({
    driver: "codex",
    assets: true,
    refuse: () =>
      login.expired
        ? new RunRefused({
            message: "Sign in again.",
            admission: { loginId: "codex", reason: "expired-login" },
          })
        : login.signedOut
          ? "The login expired."
          : undefined,
  });
  const starts = yield* Ref.make<
    ReadonlyArray<{ taskId: string; conversationId: string; take?: number }>
  >([]);
  /** What a Mate in the middle of its start does not answer yet. */
  const starting = {
    settings: false,
    offline: false,
    pictures: false,
    desk: false,
    startTimedOut: false,
    unbegunFor: undefined as string | undefined,
    standing: "unread" as TakenStanding["kind"],
    /** The take HQ has under way; it refuses a start that names another. */
    underWay: undefined as number | undefined,
    /** What befalls the task while its pictures are read. */
    whilePictures: () => {},
  };
  const hq = TakenTasks.of({
    picture: (id) =>
      Effect.sync(() => {
        starting.whilePictures();
        return starting.pictures
          ? { kind: "unreachable" }
          : id === pictureId
            ? {
                kind: "read",
                bytes: Uint8Array.from(
                  Buffer.from(
                    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLjtAAAAABJRU5ErkJggg==",
                    "base64",
                  ),
                ),
                mimeType: "image/png",
              }
            : { kind: "gone" };
      }),
    started: (request) =>
      Ref.update(starts, (kept) => [...kept, request]).pipe(
        Effect.as(
          starting.startTimedOut || starting.offline
            ? { outcome: "unreachable" as const, why: starting.offline ? "offline" : "timed out" }
            : starting.underWay === undefined || request.take === starting.underWay
              ? { outcome: "kept" as const }
              : hqConflict("not_taken_here"),
        ),
      ),
    progress: () => Effect.succeed({ outcome: "kept" }),
    stillTaken: () =>
      Effect.sync(() => ({
        kind: starting.standing,
        ...(starting.unbegunFor === undefined ? {} : { unbegunFor: starting.unbegunFor }),
      })),
  });
  const boot = world.boot.pipe(Effect.provideService(TakenTasks, hq));
  yield* boot;
  const engine = yield* world.engine;
  const owner = yield* makeOwner.pipe(
    Effect.provideServiceEffect(ZeropsLinkValues, memoryLinkValues()),
  );
  yield* owner.named(ZeropsUserId.make("ana"));
  const deliveryOn = (on: typeof engine) =>
    makeTakenTaskDelivery(() =>
      starting.settings
        ? Effect.fail(
            new ServerSettingsError({
              operation: "read-file",
              settingsPath: "settings",
              cause: null,
            }),
          )
        : Effect.succeed(agent),
    ).pipe(
      Effect.provide(SecureRandom.layerWebCrypto),
      Effect.provideService(MateEngine, {
        ...on,
        conversations: Effect.map(on.conversations, (desk) => ({
          ...desk,
          complete: desk.complete && !starting.desk,
        })),
      }),
      Effect.provideService(ZeropsMateOwner, owner),
      Effect.provideService(ZeropsSignIns, signIns),
      Effect.provideService(TakenTasks, hq),
      Effect.provide(
        serverMessagePictures.pipe(
          Layer.provide(ServerConfig.layerTest(world.dir, world.dir)),
          Layer.provide(NodeServices.layer),
        ),
      ),
    );
  const { receive, stop } = yield* deliveryOn(engine);
  return {
    world,
    boot,
    engine,
    deliveryOn,
    signIns,
    receive,
    stop,
    starting,
    login,
    starts: Ref.get(starts),
  };
});

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | attachments: claimed.attachments, → attachments: [],
it.effect(
  "RH12: A taken task frame starts one turn in the Mate's main conversation with the brief and its picture, records the task on the conversation row, and tells HQ where it started",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starts } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      yield* receive(task, noCrews);
      yield* world.settle;
      const view = yield* engine.conversation(mate);
      assert.isDefined(view);
      expect(conversationRowOf(view, { environmentId: "env", epoch: 1 }).takenTasks).toEqual([
        task.id,
      ]);
      expect(world.provider.sends).toMatchObject([
        {
          input: expect.stringContaining(`${brief}\n[Picture 1]`),
          attachments: [{ type: "image", name: "picture-1.png", mimeType: "image/png" }],
        },
      ]);
      expect(yield* starts).toEqual([{ taskId: task.id, conversationId: mate }]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | if (held.started && hq !== undefined) { → if (!held.started && hq !== undefined) {
it.effect(
  "RH13: Repeating a held take after its brief reached the agent repeats started for its conversation and leaves one turn",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starts } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      yield* receive(task, noCrews);
      yield* world.settle;
      yield* receive(task, noCrews);
      yield* world.settle;
      expect(yield* world.runs).toMatchObject([{ state: "running" }]);
      expect(yield* starts).toEqual([
        { taskId: task.id, conversationId: mate },
        { taskId: task.id, conversationId: mate },
      ]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | if (agent === undefined) return → if (agent === undefined || main?.activeRun != null) return
it.effect(
  "RH14: A taken task received during another turn queues its own brief and reports started only after that turn ends and the agent receives it",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starts } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      yield* world.tell({ _tag: "Send", text: "Check the layout." });
      yield* receive(task, noCrews);
      yield* receive(task, noCrews);
      yield* world.settle;
      expect(yield* world.runs).toMatchObject([{ state: "running" }, { state: "queued" }]);
      expect(yield* starts).toEqual([]);
      yield* world.agent((provider, thread) => provider.end(thread, { state: "completed" }));
      expect(yield* world.runs).toMatchObject([{ state: "ended" }, { state: "running" }]);
      expect(yield* starts).toEqual([{ taskId: task.id, conversationId: mate }]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | if (standing.kind === "over") yield* Effect.uninterruptible(release(taskId, unbegun)); →
it.effect(
  "RH-DONEBEFORE: A refused brief whose task ended at HQ before the Mate's update is let go when the updated Mate links, so Try again after it, or one its record already holds, works on no task; breaks: a task marked done becomes the conversation's current task again",
  () =>
    Effect.gen(function* () {
      const seen = [];
      for (const triedBefore of [false, true]) {
        const { world, boot, engine, deliveryOn, receive, starting, login, starts } = yield* inMate;
        yield* engine.assignAgent(mate, agent);
        login.signedOut = true;
        yield* receive(task, noCrews);
        yield* world.settle;
        login.signedOut = false;
        const held = yield* engine.taskTake(task.id);
        assert.isDefined(held);
        const again = () => world.tell({ _tag: "Send", text: "Try again.", continues: held.runId });
        if (triedBefore) {
          yield* again();
          yield* world.agent((provider, thread) => provider.end(thread, { state: "completed" }));
        }
        // The updated Mate reads no older snapshot: it folds the conversation from its events.
        yield* world.within(
          Effect.flatMap(SqlClient.SqlClient, (sql) => sql`DELETE FROM engine_snapshot`),
        );
        yield* world.crash;
        yield* boot;
        const updated = yield* world.engine;
        const { letGoEnded } = yield* deliveryOn(updated);
        const told = (yield* starts).length;
        yield* letGoEnded;
        const unread = (yield* updated.taskTake(task.id)) !== undefined;
        starting.standing = "taken";
        yield* letGoEnded;
        const stillTaken = (yield* updated.taskTake(task.id)) !== undefined;
        starting.standing = "over";
        yield* letGoEnded;
        const over = (yield* updated.taskTake(task.id)) !== undefined;
        yield* triedBefore ? world.tell({ _tag: "Send", text: "And the footer." }) : again();
        yield* world.settle;
        const sent = JSON.stringify(world.provider.sends.at(-1));
        seen.push({
          holds: [unread, stillTaken, over],
          runs: (yield* world.runs).map(({ state }) => state),
          toldSince: (yield* starts).length - told,
          named: sent.includes(task.id),
        });
      }
      const freed = { holds: [true, true, false], toldSince: 0, named: false };
      expect(seen).toEqual([
        { ...freed, runs: ["ended", "running"] },
        { ...freed, runs: ["ended", "ended", "running"] },
      ]);
    }),
);

// witness: apps/server/src/engine/store/takenTaskHolds.ts | HAVING max(begun) = 0 → HAVING max(begun) >= 0
it.effect(
  "RH-DONEATWORK: A task that ended at HQ while its Try again is at work is left to that turn, and let go once the turn ended; breaks: a new link stops a person's work in the middle of its turn",
  () =>
    Effect.gen(function* () {
      const { world, engine, deliveryOn, receive, starting, login } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      login.signedOut = true;
      yield* receive(task, noCrews);
      yield* world.settle;
      login.signedOut = false;
      const held = yield* engine.taskTake(task.id);
      assert.isDefined(held);
      yield* world.tell({ _tag: "Send", text: "Try again.", continues: held.runId });
      yield* world.settle;
      starting.standing = "over";
      const { letGoEnded } = yield* deliveryOn(engine);
      yield* letGoEnded;
      yield* world.settle;
      const atWork = [
        (yield* world.runs).at(-1)?.state,
        (yield* engine.taskTake(task.id)) !== undefined,
      ];
      yield* world.agent((provider, thread) => provider.end(thread, { state: "completed" }));
      yield* letGoEnded;
      expect([atWork, yield* engine.taskTake(task.id)]).toEqual([["running", true], undefined]);
    }),
);

// witness: apps/server/src/engine/store/takenTaskHolds.ts | ON later.conversation_id = brief.conversation_id AND later.joins = brief.run_id → ON later.conversation_id = brief.conversation_id AND later.joins = later.run_id
it.effect(
  "RH-HELDAGAIN: Repeating a held brief reports a start only after Try again reaches the agent, even across a restart",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, login, starts } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      login.signedOut = true;
      yield* receive(task, noCrews);
      yield* world.settle;
      yield* receive(task, noCrews);
      const refused = { runs: (yield* world.runs).map(({ state }) => state), told: yield* starts };
      login.signedOut = false;
      const held = yield* engine.taskTake(task.id);
      assert.isDefined(held);
      yield* world.tell({ _tag: "Send", text: "Try again.", continues: held.runId });
      yield* world.settle;
      yield* receive(task, noCrews);
      const start = { taskId: task.id, conversationId: mate };
      expect({ refused, told: yield* starts }).toEqual({
        refused: { runs: ["ended"], told: [] },
        told: [start, start],
      });
      yield* world.agent((provider, thread) => provider.end(thread, { state: "completed" }));
      yield* world.crash;
      yield* world.boot;
      const restarted = yield* world.engine;
      expect(yield* restarted.taskTake(task.id)).toEqual({ ...held, started: true });
    }),
);

// witness: apps/server/src/engine/domain/decide.send.ts | if (run.state !== "ended") stop(b, run.id); → if (run.state !== "ended" && run.state !== "queued") stop(b, run.id);
it.effect("RH15: A task-stop withdraws the taken brief still queued behind a person's turn", () =>
  Effect.gen(function* () {
    const { world, engine, receive, stop, starts } = yield* inMate;
    yield* engine.assignAgent(mate, agent);
    yield* world.tell({ _tag: "Send", text: "Check the layout." });
    yield* receive(task, noCrews);
    yield* stop(stopFrame, () => Effect.void, noCrewToLetGo);
    expect(yield* world.runs).toMatchObject([{ state: "running" }, { state: "ended" }]);
    yield* world.agent((provider, thread) => provider.end(thread, { state: "completed" }));
    expect(world.provider.sends).toHaveLength(1);
    expect(yield* starts).toEqual([]);
  }),
);

// witness: apps/server/src/engine/store/takenTaskHolds.ts | WHERE engine_task_take.run_id IS NULL AND ${hold.fromHq ? 1 : 0} = 1 → WHERE engine_task_take.run_id IS NOT NULL AND ${hold.fromHq ? 1 : 0} = 1
it.effect(
  "RH16: A later taken frame for a released task starts a fresh brief once the release stopped the delivered turn",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, stop, starts } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      yield* receive(task, noCrews);
      yield* world.settle;
      yield* stop(stopFrame, () => Effect.void, noCrewToLetGo);
      yield* receive(task, noCrews);
      yield* world.settle;
      expect(yield* world.runs).toMatchObject([{ state: "ended" }, { state: "running" }]);
      yield* world.agent((provider, thread) => provider.end(thread, { state: "completed" }));
      expect(world.provider.sends).toHaveLength(2);
      expect(yield* starts).toEqual([
        { taskId: task.id, conversationId: mate },
        { taskId: task.id, conversationId: mate },
      ]);
    }),
);

// witness: apps/server/src/engine/store/takenTaskHolds.ts | WHERE engine_task_take.run_id IS NULL AND ${hold.fromHq ? 1 : 0} = 1 → WHERE ${hold.fromHq ? 0 : 1} = 1 OR engine_task_take.run_id IS NULL
it.effect(
  "RH17: If an older browser sends the brief during delivery, the Mate reports it held and later browser sends cannot duplicate or revive it",
  () =>
    Effect.gen(function* () {
      for (const browserFirst of [true, false]) {
        const { world, engine, receive, stop, starts } = yield* inMate;
        const browserSend = (id: string) =>
          engine.wire.send(
            {
              conversationId: mate,
              commandId: CommandId.make(id),
              protocol: MATE_ENGINE_PROTOCOLS[0]!,
              text: brief,
              taken: { taskId: task.id, source: task.source },
            },
            { subject: zeropsSubjectOf(ZeropsUserId.make("ana")), environmentId: "env", epoch: 1 },
          );
        yield* engine.assignAgent(mate, agent);
        const duringDelivery = browserFirst
          ? browserSend("browser-first").pipe(Effect.orDie, Effect.andThen(noCrews))
          : noCrews;
        expect(yield* receive(task, duringDelivery)).toEqual({
          heard: browserFirst ? "held" : "sent",
        });
        yield* world.settle;
        const refused = { _tag: "Rejected", rejection: { reason: "task-brief-unavailable" } };
        expect(yield* browserSend("browser-task-7")).toEqual(refused);
        yield* stop(stopFrame, () => Effect.void, noCrewToLetGo);
        expect(yield* browserSend("browser-task-7-late")).toEqual(refused);
        expect(yield* world.runs).toMatchObject([{ state: "running" }]);
        expect(yield* starts).toEqual([{ taskId: task.id, conversationId: mate }]);
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | const held = yield* engine.taskTake(taskId); → if (stopId !== undefined) yield* sendAck({ type: "task-stop-ack", taskId, stopId }); const held = yield* engine.taskTake(taskId);
it.effect(
  "RH18: A taken task stop is acknowledged by its ID after the hold is released, and a replay is acknowledged without another release",
  () =>
    Effect.gen(function* () {
      const { engine, receive, stop } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      yield* receive(task, noCrews);
      expect(yield* engine.taskTake(task.id)).toMatchObject({ conversationId: mate });

      const stopId = "f027ed8e-1ae9-4be6-accf-e49073987621";
      const acknowledged: TaskStopAckUp[] = [];
      const sendAck = (ack: TaskStopAckUp) =>
        Effect.gen(function* () {
          const held = yield* engine.taskTake(task.id).pipe(Effect.orDie);
          expect(held).toBeUndefined();
          acknowledged.push(ack);
        });
      const takenStop = { ...stopFrame, stopId };
      const ack = { type: "task-stop-ack", taskId: task.id, stopId };
      yield* stop(takenStop, sendAck, noCrewToLetGo);
      expect(acknowledged).toEqual([ack]);
      yield* stop(takenStop, sendAck, noCrewToLetGo);
      expect(acknowledged).toEqual([ack, ack]);
      const events = yield* engine.eventsAfter(mate, 0);
      expect(events.filter((event) => event._tag === "TaskTakeReleased")).toMatchObject([
        { taskId: task.id },
      ]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | if (crewHold !== undefined) { → if (false) {
it.effect(
  "RH19: A taken task one of the Mate's crews holds starts no turn: one a crew works is told started in the main conversation, one a crew has up next stays not started",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starts } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      const held = (hold: TaskHeldByCrew["hold"]) => Effect.succeed(new Map([[task.id, { hold }]]));
      yield* receive(task, held("waits"));
      yield* world.settle;
      const whileWaiting = yield* starts;
      yield* receive(task, held("works"));
      yield* world.settle;
      expect([yield* world.runs, whileWaiting, yield* starts]).toEqual([
        [],
        [],
        [{ taskId: task.id, conversationId: mate }],
      ]);
    }),
);

// witness: apps/server/src/engine/store/takenTaskHolds.ts | take = excluded.take → take = take
it.effect(
  "RH-TAKENUMBER: Every start told of a take carries the number its brief came with, a repeat's and a restarted Mate's too, and the task put back and taken again carries the new one; breaks: HQ files the start under another take of the task",
  () =>
    Effect.gen(function* () {
      const { world, boot, engine, deliveryOn, receive, starts } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      yield* receive({ ...task, take: 41 }, noCrews);
      yield* world.settle;
      yield* world.agent((provider, thread) => provider.end(thread, { state: "completed" }));
      yield* world.crash;
      yield* boot;
      const restarted = yield* deliveryOn(yield* world.engine);
      yield* restarted.receive({ ...task, take: 41 }, noCrews);
      yield* restarted.stop(stopFrame, () => Effect.void, noCrewToLetGo);
      yield* world.settle;
      yield* restarted.receive({ ...task, take: Number.MAX_SAFE_INTEGER }, noCrews);
      yield* world.settle;
      yield* restarted.receive({ ...task, take: Number.MAX_SAFE_INTEGER }, noCrews);
      expect((yield* starts).map(({ take }) => take)).toEqual([
        41,
        41,
        Number.MAX_SAFE_INTEGER,
        Number.MAX_SAFE_INTEGER,
      ]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | task.take !== undefined && crewHold.take !== task.take → false
it.effect(
  "RH-CREWEARLIER: A crew's run still finishing an earlier take keeps its own number, and the new take's brief is tried again and sent once the run ended; breaks: the Board says the new take started while nobody works on it",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starting, starts } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      starting.underWay = 42;
      starting.standing = "taken";
      const finishing = Effect.succeed(
        new Map<string, TaskHeldByCrew>([[task.id, { hold: "works", take: 41 }]]),
      );
      const unnumbered = yield* receive(task, finishing);
      const during = yield* receive({ ...task, take: 42 }, finishing);
      const after = yield* receive({ ...task, take: 42 }, noCrews, undefined, true);
      yield* world.settle;
      expect([unnumbered.heard, during.heard, after.heard, yield* starts]).toEqual([
        "not-now",
        "not-now",
        "sent",
        // The refused one is the crew's own run, told under its own number.
        [
          { taskId: task.id, conversationId: mate, take: 41 },
          { taskId: task.id, conversationId: mate, take: 42 },
        ],
      ]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | crewHold.take !== task.take → false
it.effect(
  "RH-CREWRETRY: A new brief waits while an earlier crew take is queued or its start report times out, then starts once the crew lets go",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starting } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      starting.underWay = 42;
      starting.standing = "taken";
      const next = { ...task, take: 42 };
      starting.startTimedOut = true;
      for (const { hold, take, heard } of [
        { hold: "waits", take: 42, heard: "crew" },
        { hold: "works", take: 42, heard: "crew" },
        { hold: "waits", take: 41, heard: "not-now" },
        { hold: "works", take: 41, heard: "not-now" },
      ] as const) {
        const held = Effect.succeed(new Map([[task.id, { hold, take }]]));
        expect((yield* receive(next, held, undefined, true)).heard).toBe(heard);
      }
      starting.startTimedOut = false;
      expect(yield* receive(next, noCrews, undefined, true)).toEqual({ heard: "sent" });
      yield* world.settle;
      expect(world.provider.sends).toHaveLength(1);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | if (!(yield* crewsLetGo(taskId, take))) return false; → if (false) return false;
it.effect(
  "RH20: HQ's stop of a taken task releases the conversation's take and has the Mate's crews let go of it before it is acknowledged, and a stop a crew could not record is left unacknowledged for HQ to tell again; breaks: a crew goes on working a task stopped on the Board while HQ hears the Mate let go",
  () =>
    Effect.gen(function* () {
      const { engine, receive, stop } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      yield* receive(task, noCrews);
      const crewHolds = yield* Ref.make<ReadonlySet<string>>(new Set([task.id]));
      const crewsLetGo = (taskId: string) =>
        Ref.update(crewHolds, (held) => new Set([...held].filter((each) => each !== taskId))).pipe(
          Effect.as(true),
        );
      const acknowledged: Array<{ ack: TaskStopAckUp; holds: ReadonlyArray<string> }> = [];
      const sendAck = (ack: TaskStopAckUp) =>
        Effect.gen(function* () {
          expect(yield* engine.taskTake(task.id).pipe(Effect.orDie)).toBeUndefined();
          acknowledged.push({ ack, holds: [...(yield* Ref.get(crewHolds))] });
        });
      const stopId = "5b1d2c3e-4f50-4a61-8b72-9c83d4e5f601";
      const whileHeld = yield* stop({ ...stopFrame, stopId }, sendAck, () => Effect.succeed(false));
      const unrecorded = [...acknowledged];
      const letGo = yield* stop({ ...stopFrame, stopId }, sendAck, crewsLetGo);
      expect([whileHeld, unrecorded, letGo, acknowledged]).toEqual([
        false,
        [],
        true,
        [{ ack: { type: "task-stop-ack", taskId: task.id, stopId }, holds: [] }],
      ]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | ...(crewRefused === undefined ? {} : { crewRefused }), → ...{},
it.effect(
  "RH-TAKE-CREW: A taken task whose Take names a crew goes to that crew as the owner, from the main conversation, and starts no turn there; one the crew refused is the main conversation's own, its brief keeping why; breaks: a Board Take onto a crew also runs the task in the main conversation, or a refused crew leaves the taken task with nobody on it or the person with no word of why the Mate does it alone",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      const asked: Array<{ main: string; startedBy: string }> = [];
      const refused: CrewTakeRefused = { crewId: "crew2", crew: "Color", reason: "off-main" };
      const crewTake =
        (answer: CrewTakeRefused | null) => (main: string, startedBy: ZeropsUserId) =>
          Effect.sync(() => {
            asked.push({ main, startedBy });
            return answer;
          });
      yield* receive(task, noCrews, crewTake(null));
      yield* world.settle;
      const whileCrew = yield* world.runs;
      yield* receive(task, noCrews, crewTake(refused));
      yield* world.settle;
      const run = runId(mate, 1);
      const told = (yield* world.items(run)).map(({ body }) => body.from);
      expect([told, whileCrew, asked, (yield* world.runs).length]).toEqual([
        [expect.objectContaining({ crewRefused: refused })],
        [],
        [
          { main: mate, startedBy: "ana" },
          { main: mate, startedBy: "ana" },
        ],
        1,
      ]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | if (crewTake !== undefined) { → if (crewTake !== undefined && main !== undefined) {
it.effect(
  "RH-TAKE-CREW-FIRST: A Take onto a crew of a Mate with no conversation yet makes the Mate's first one and asks the crew from it; one the crew refused runs in that same conversation, its brief keeping why; breaks: the crew is never asked, the Mate does the task alone and its card does not say so",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive } = yield* inMate;
      const asked: Array<string> = [];
      const refused: CrewTakeRefused = { crewId: "crew2", crew: "Color", reason: "off-main" };
      const crewTake = (answer: CrewTakeRefused | null) => (main: string) =>
        Effect.sync(() => {
          asked.push(main);
          return answer;
        });
      const conversations = Effect.map(engine.conversations, ({ views }) =>
        views.map(({ conversationId, agent: has }) => ({ conversationId, agent: has != null })),
      );
      const given = yield* receive(task, noCrews, crewTake(null));
      yield* world.settle;
      const whileCrew = yield* conversations;
      const alone = yield* receive(task, noCrews, crewTake(refused));
      yield* world.settle;
      const [first] = whileCrew;
      assert(first !== undefined);
      const told = (yield* world.items(runId(first.conversationId, 1))).map(
        ({ body }) => body.from,
      );
      expect([given, alone, asked, whileCrew, yield* conversations, told]).toEqual([
        { heard: "crew" },
        { heard: "sent" },
        [first.conversationId, first.conversationId],
        [{ conversationId: first.conversationId, agent: true }],
        whileCrew,
        [expect.objectContaining({ crewRefused: refused })],
      ]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | other === undefined || → false ||
it.effect(
  "RH-UNHELD: If the conversation is archived during delivery, the refusal leaves the brief available for a retry",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starting } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      const duringDelivery = world
        .tell({ _tag: "Archive" })
        .pipe(Effect.orDie, Effect.andThen(noCrews));
      expect(yield* receive(task, duringDelivery)).toEqual({
        heard: "not-now",
        why: "the conversation refused it: archived",
      });
      expect(yield* engine.taskTake(task.id)).toBeUndefined();
      yield* world.tell({ _tag: "Unarchive" });
      starting.standing = "taken";
      expect(yield* receive(task, noCrews, undefined, true)).toEqual({ heard: "sent" });
      yield* world.settle;
      expect(yield* world.runs).toMatchObject([{ state: "running" }]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | if (brief.kind === "not-now") return notNow("its pictures could not be read"); → if (brief.kind === "not-now") return { heard: "sent" };
it.effect(
  "RH-NOTNOW: Unread settings, conversations or pictures delay delivery with a reason, then a retry sends the brief once",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starting, starts } = yield* inMate;
      starting.settings = true;
      expect(yield* receive(task, noCrews)).toEqual({
        heard: "not-now",
        why: "the agent settings could not be read",
      });
      starting.settings = false;
      yield* engine.assignAgent(mate, agent);
      starting.desk = true;
      const desk = yield* receive(task, noCrews);
      starting.desk = false;
      starting.standing = "taken";
      starting.pictures = true;
      const retry = receive(task, noCrews, undefined, true);
      const pictures = yield* retry;
      yield* world.settle;
      const early = yield* world.runs;
      starting.pictures = false;
      const next = yield* retry;
      const again = yield* receive(task, noCrews);
      yield* world.settle;
      expect({ desk, pictures, early, next, again }).toEqual({
        desk: { heard: "not-now", why: "the conversations are not all read yet" },
        pictures: { heard: "not-now", why: "its pictures could not be read" },
        early: [],
        next: { heard: "sent" },
        again: { heard: "held" },
      });
      expect((yield* starts)[0]).toEqual({ taskId: task.id, conversationId: mate });
      expect(yield* world.runs).toMatchObject([{ state: "running" }]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | if (endedMeanwhile !== undefined) return endedMeanwhile; →
it.effect(
  "RH-TAKEOVER: A retry waits for HQ and skips a task that ended before delivery or while its pictures loaded",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starting } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      let crewAsked = 0;
      const again = receive(
        task,
        noCrews,
        () =>
          Effect.sync(() => {
            crewAsked += 1;
            return { reason: "no-crew" as const };
          }),
        true,
      );
      const unsaid = yield* again;
      starting.standing = "over";
      const over = yield* again;
      const early = { runs: yield* world.runs, crewAsked };
      starting.standing = "taken";
      starting.whilePictures = () => {
        starting.standing = "over";
      };
      const meanwhile = yield* again;
      yield* world.settle;
      const late = yield* world.runs;
      starting.standing = "taken";
      starting.whilePictures = () => {};
      expect({ unsaid, over, early, meanwhile, late, taken: yield* again }).toEqual({
        unsaid: { heard: "not-now", why: "HQ did not say whether it is still taken" },
        over: { heard: "over" },
        early: { runs: [], crewAsked: 0 },
        meanwhile: { heard: "over" },
        late: [],
        taken: { heard: "sent" },
      });
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | task.taker.mateProjectId !== environment.projectId → false
it.effect(
  "RH-STILLTAKEN: HQ must confirm the task is still taken here before a retry can start it",
  () =>
    Effect.gen(function* () {
      const listed = (state: string, mateProjectId: string | null) => ({
        tasks: [
          { id: "other", state: "queued" },
          { id: task.id, state, taker: mateProjectId && { kind: "person", mateProjectId } },
        ],
      });
      for (const [start, expected] of [
        [{ startedAt: null }, zeropsSubjectOf(ZeropsUserId.make("ana"))],
        [{ startedAt: "2026-01-01T00:00:00Z" }, undefined],
        [{}, undefined],
      ] as const) {
        const { stillTaken } = yield* tasksAtHq(() =>
          Response.json({
            tasks: [
              {
                id: task.id,
                state: "taken",
                take: 41,
                taker: { kind: "person", userId: "ana", mateProjectId: "this-mate" },
                ...start,
              },
            ],
          }),
        );
        expect((yield* stillTaken(task.id, 41)).unbegunFor).toBe(expected);
      }
      const asked: Array<string> = [];
      const answers = [
        { status: 200, body: listed("taken", "this-mate") },
        { status: 200, body: listed("taken", "other-mate") },
        { status: 200, body: listed("queued", null) },
        { status: 200, body: { tasks: [] } },
        { status: 200, body: { tasks: [{ id: task.id, state: "taken" }] } },
        { status: 503, body: {} },
        { status: 200, body: {} },
      ];
      const said: Array<TakenStanding["kind"]> = [];
      for (const row of [
        { state: "review", stored: "taken", take: 41 },
        { state: "taken", take: 42 },
        { state: "taken" },
        { state: "taken", take: 0 },
        { state: "review" },
        { state: "unknown" },
      ]) {
        const { stillTaken } = yield* tasksAtHq(() =>
          Response.json({
            tasks: [{ id: task.id, taker: { mateProjectId: "this-mate" }, ...row }],
          }),
        );
        said.push((yield* stillTaken(task.id, 41)).kind);
      }
      for (const { status, body } of answers) {
        const { stillTaken } = yield* tasksAtHq((request) => {
          asked.push(`${request.method} ${request.url} ${request.headers.authorization}`);
          return new Response(JSON.stringify(body), { status });
        });
        said.push((yield* stillTaken(task.id)).kind);
      }
      expect({ said, asked: new Set(asked) }).toEqual({
        said: [
          "taken",
          "over",
          "unread",
          "unread",
          "unread",
          "unread",
          "taken",
          "over",
          "over",
          "over",
          "unread",
          "unread",
          "unread",
        ],
        asked: new Set(["GET https://hq.test/api/mate/tasks Project key"]),
      });
    }).pipe(
      Effect.provide(
        ServerConfig.layerTest("/tmp", { prefix: "still-taken-" }).pipe(
          Layer.provide(NodeServices.layer),
        ),
      ),
    ),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | ...takeNamed(input.take), →
it.effect(
  "RH-TAKEWIRE: A start and a crew's word reach HQ with the take number they were given, and without the field where there is none; breaks: HQ judges each word as an unnumbered one",
  () =>
    Effect.gen(function* () {
      const told: Array<unknown> = [];
      const hq = yield* tasksAtHq((request) => {
        if (request.body._tag === "Uint8Array")
          told.push(JSON.parse(new TextDecoder().decode(request.body.body)));
        return new Response(null, { status: 204 });
      });
      const claim = { conversationId: "tasks", take: 41 };
      expect(yield* hq.claim("t", claim)).toBe("claimed");
      expect(told.shift()).toEqual(claim);
      for (const [status, body, expected] of [
        [404, {}, "unknown"],
        [200, {}, "unknown"],
        [429, {}, "unknown"],
        [503, {}, "unknown"],
        [409, { code: "conflict", reason: "not_taken_here" }, "over"],
        [404, { code: "not_found", reason: "task_not_found" }, "over"],
      ] as const) {
        const door = yield* tasksAtHq((request) => {
          expect([request.method, request.url]).toEqual([
            "POST",
            "https://hq.test/api/mate/tasks/t/take",
          ]);
          return Response.json(body, { status });
        });
        expect(yield* door.claim("t", claim)).toBe(expected);
      }
      const start = { conversationId: "chat" };
      const word = { seq: 3, state: "working", done: 0, total: 1 } as const;
      yield* hq.started({ taskId: "t", ...start, take: 41 });
      yield* hq.started({ taskId: "t", ...start });
      yield* hq.progress({ taskId: "t", ...word, take: 41 });
      yield* hq.progress({ taskId: "t", ...word });
      expect(told).toEqual([{ ...start, take: 41 }, start, { ...word, take: 41 }, word]);
    }).pipe(
      Effect.provide(
        ServerConfig.layerTest("/tmp", { prefix: "take-wire-" }).pipe(
          Layer.provide(NodeServices.layer),
        ),
      ),
    ),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | if (!older && task.take !== undefined && task.take !== held.take) → if (false)
it.effect(
  "RH-TAKE-HOLD: A different giving waits for the original hold without repeating its start",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starts } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      yield* receive({ ...task, take: 41 }, noCrews);
      yield* world.settle;
      const before = yield* starts;
      const reply = yield* receive({ ...task, take: 42 }, noCrews);
      expect([reply.heard, yield* starts]).toEqual(["not-now", before]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | const older = held?.take === undefined && task.take !== undefined; → const older = false;
it.effect(
  "RH-TAKE-OLDER: A numbered brief is a task's own where the conversation holds it from before HQ numbered them: one whose login had run out goes again with its number and starts after the sign-in, one the agent has is told started under the number and not sent twice; breaks: a task taken before the numbers never starts",
  () =>
    Effect.gen(function* () {
      const numbered = { ...task, take: 41 };
      const waiting = yield* inMate;
      yield* waiting.engine.assignAgent(mate, agent);
      waiting.login.expired = true;
      yield* waiting.receive(task, noCrews);
      yield* waiting.world.settle;
      expect(yield* waiting.starts).toEqual([]);
      waiting.login.expired = false;
      expect((yield* waiting.receive(numbered, noCrews)).heard).toBe("sent");
      yield* waiting.world.settle;
      expect((yield* waiting.receive(numbered, noCrews)).heard).toBe("held");
      expect([...new Set((yield* waiting.starts).map((start) => start.take))]).toEqual([41]);

      const working = yield* inMate;
      yield* working.engine.assignAgent(mate, agent);
      yield* working.receive(task, noCrews);
      yield* working.world.settle;
      const sends = working.world.provider.sends.length;
      expect((yield* working.receive(numbered, noCrews)).heard).toBe("held");
      yield* working.world.settle;
      expect((yield* working.starts).at(-1)?.take).toBe(41);
      expect(working.world.provider.sends.length).toBe(sends);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | brief?.principal.subject !== zeropsSubjectOf(person) → false
it.effect(
  "RH-TAKE-OLDLEFT: A brief held from before the numbers does not start from its numbered frame once it could no longer start by itself: a day after its refusal, or after other words in its conversation; breaks: a Mate's update starts work nobody asked for any more",
  () =>
    Effect.gen(function* () {
      for (const later of ["a day", "other words"] as const) {
        const { world, engine, receive, login, starts } = yield* inMate;
        yield* engine.assignAgent(mate, agent);
        login.expired = true;
        yield* receive(task, noCrews);
        yield* world.settle;
        login.expired = false;
        if (later === "a day") yield* world.advance(86_400_000);
        else {
          yield* world.tell({ _tag: "Send", text: "Check the layout." });
          yield* world.agent((provider, thread) => provider.end(thread, { state: "completed" }));
        }
        const sends = world.provider.sends.length;
        expect((yield* receive({ ...task, take: 41 }, noCrews)).heard).toBe("not-now");
        yield* world.settle;
        expect([later, world.provider.sends.length, yield* starts]).toEqual([later, sends, []]);
        expect((yield* engine.taskTake(task.id))?.started).toBe(false);
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | held.take === undefined || held.take === take → held.take === take
it.effect(
  "RH-STOP-OLDER: HQ's numbered stop ends a take held from before HQ numbered them, and the next one starts; breaks: a task put back on the Board goes on in the conversation while HQ hears it stopped, and can never be taken there again",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starts, stop } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      yield* receive(task, noCrews);
      yield* world.settle;
      const ended = yield* stop({ ...stopFrame, take: 41 }, () => Effect.void, noCrewToLetGo);
      yield* world.settle;
      const held = yield* engine.taskTake(task.id);
      const next = yield* receive({ ...task, take: 42 }, noCrews);
      yield* world.settle;
      expect([ended, held, next.heard, (yield* starts).map((start) => start.take)]).toEqual([
        true,
        undefined,
        "sent",
        [undefined, 42],
      ]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | take === undefined || held.take === undefined || held.take === take → true
it.effect(
  "RH-OLD-OUTBOX: A delayed stop releases only its own hold and carries its original number to the crews",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starting, starts, boot, deliveryOn } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      starting.offline = true;
      yield* receive(task, noCrews);
      yield* world.settle;
      yield* world.kill;
      starting.offline = false;
      yield* boot;
      const restarted = yield* world.engine;
      const { stop, receive: again } = yield* deliveryOn(restarted);
      yield* stop(stopFrame, () => Effect.void, noCrewToLetGo);
      yield* again({ ...task, take: 42 }, noCrews);
      yield* world.advance(1000);
      expect((yield* starts).map((start) => start.take)).toEqual([undefined, 42]);
      const stopped: Array<number | undefined> = [];
      yield* stop(
        { ...stopFrame, take: 41 },
        () => Effect.void,
        (_, take) => Effect.sync(() => stopped.push(take) > 0),
      );
      expect([(yield* restarted.taskTake(task.id))?.take, stopped]).toEqual([42, [41]]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | standing.unbegunFor === retry.principal.subject → true
it.effect(
  "RH-LOGIN-BRIEF: After a restart a later sign-in starts a refused brief once when HQ confirms the same take has yet to begin",
  () =>
    Effect.gen(function* () {
      const { world, engine, boot, deliveryOn, signIns, login, starting, receive, starts } =
        yield* inMate;
      const signer = { by: ZeropsUserId.make("ana") };
      yield* engine.assignAgent(mate, agent);
      yield* signIns.save("codex", signer);
      yield* world.advance(1);
      login.expired = true;
      yield* receive({ ...task, take: 41 }, noCrews);
      yield* world.settle;
      login.expired = false;
      starting.standing = "taken";
      starting.unbegunFor = zeropsSubjectOf(signer.by);
      yield* world.advance(1);
      yield* signIns.save("other", signer);
      const before = yield* deliveryOn(engine);
      yield* before.letGoEnded;
      yield* signIns.save("codex", signer);
      yield* signIns.clear("codex");
      yield* before.letGoEnded;
      expect(yield* world.runs).toHaveLength(1);
      starting.standing = "unread";
      yield* signIns.save("codex", signer);
      yield* before.letGoEnded;
      yield* world.crash;
      yield* boot;
      const after = yield* deliveryOn(yield* world.engine);
      starting.standing = "taken";
      starting.unbegunFor = undefined;
      yield* after.letGoEnded;
      starting.unbegunFor = zeropsSubjectOf(ZeropsUserId.make("other"));
      yield* after.letGoEnded;
      expect(yield* world.runs).toHaveLength(1);
      starting.unbegunFor = zeropsSubjectOf(signer.by);
      yield* Effect.all([after.letGoEnded, after.letGoEnded], { concurrency: 2 });
      yield* world.settle;
      expect(yield* starts).toEqual([{ taskId: task.id, conversationId: mate, take: 41 }]);
      expect((yield* (yield* world.engine).taskTake(task.id))?.started).toBe(true);
      expect(yield* world.run(runId(mate, 2))).toMatchObject({
        state: "running",
        joins: runId(mate, 1),
      });
      expect((yield* (yield* world.engine).taskTake(task.id))?.started).toBe(true);
      expect(JSON.stringify(world.provider.sends.at(-1))).toContain(brief);
      expect(JSON.stringify(world.provider.sends.at(-1))).not.toContain("Try again");
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts |                 ...takeNamed(task.take), →                 ...{},
it.effect(
  "RH-BRIEFNAMESTAKE: A taken task's brief stands in the conversation with the take it came with; breaks: its card cannot say which take its Mark done is for",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      yield* receive({ ...task, take: 41 }, noCrews);
      yield* world.settle;
      const briefs = yield* world.within(
        Effect.flatMap(
          SqlClient.SqlClient,
          (sql) => sql<{ readonly body_json: string }>`
            SELECT body_json FROM engine_item WHERE kind = 'person'
          `,
        ),
      );
      expect(briefs.map(({ body_json }) => JSON.parse(body_json).from.take)).toEqual([41]);
    }),
);
