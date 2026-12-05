import { assert, expect, it } from "@effect/vitest";
import { ProviderInstanceId, ZeropsUserId, type ConversationAgent } from "@t3tools/contracts";
import { KeyLinkDown } from "@t3tools/shared/mateLink";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../config.ts";
import { MateEngine } from "../engine/MateEngine.ts";
import { TakenTasks } from "../engine/ports.ts";
import { conversationRowOf } from "../engine/read/conversationRow.ts";
import { makeEngineWorld, mate } from "../engine/testing/pump/engineWorld.ts";
import { serverMessagePictures } from "./engineAdapters.ts";
import { ZeropsMateOwner, make as makeOwner } from "./ZeropsMateOwner.ts";
import { makeTakenTaskDelivery } from "./ZeropsTakenTasks.ts";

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

const agent: ConversationAgent = {
  instanceId: ProviderInstanceId.make("codex"),
  driver: "codex",
  model: "test-model",
  profile: { kind: "mate" },
};

const inMate = Effect.gen(function* () {
  const world = yield* makeEngineWorld({ driver: "codex", assets: true });
  const starts = yield* Ref.make<ReadonlyArray<{ taskId: string; conversationId: string }>>([]);
  const hq = TakenTasks.of({
    picture: (id) =>
      Effect.succeed(
        id === pictureId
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
          : { kind: "gone" },
      ),
    started: (request) =>
      Ref.update(starts, (kept) => [...kept, request]).pipe(Effect.as({ outcome: "kept" })),
    progress: () => Effect.succeed({ outcome: "kept" }),
  });
  yield* world.boot.pipe(Effect.provideService(TakenTasks, hq));
  const engine = yield* world.engine;
  const owner = yield* makeOwner;
  yield* owner.named(ZeropsUserId.make("ana"));
  const receive = yield* makeTakenTaskDelivery(() => Effect.succeed(agent)).pipe(
    Effect.provide(SecureRandom.layerWebCrypto),
    Effect.provideService(MateEngine, engine),
    Effect.provideService(ZeropsMateOwner, owner),
    Effect.provideService(TakenTasks, hq),
    Effect.provide(
      serverMessagePictures.pipe(
        Layer.provide(ServerConfig.layerTest(world.dir, world.dir)),
        Layer.provide(NodeServices.layer),
      ),
    ),
  );
  return { world, engine, receive, starts: Ref.get(starts) };
});

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | attachments: claimed.attachments, → attachments: [],
it.effect(
  "RH+1: A taken task frame starts one turn in the Mate's main conversation with the brief and its picture, records the task on the conversation row, and tells HQ where it started",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starts } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      yield* receive(task);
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

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | if (desk.views.some((view) => view.takenTasks?.includes(task.id))) return; → if (desk.views.some((view) => view.takenTasks?.includes(task.source.title))) return;
it.effect(
  "RH+2: Repeated delivery of a taken task frame leaves one turn even when both frames arrive together",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starts } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      yield* Effect.all([receive(task), receive(task)], { concurrency: "unbounded" });
      yield* world.settle;
      expect(yield* world.runs).toMatchObject([{ state: "running" }]);
      expect(yield* starts).toEqual([{ taskId: task.id, conversationId: mate }]);
    }),
);

// witness: apps/server/src/zerops/ZeropsTakenTasks.ts | if (agent === undefined) return; → if (agent === undefined || main?.activeRun != null) return;
it.effect(
  "RH+3: A taken task received during another turn queues its own brief and reports started only after that turn ends and the agent receives it",
  () =>
    Effect.gen(function* () {
      const { world, engine, receive, starts } = yield* inMate;
      yield* engine.assignAgent(mate, agent);
      yield* world.tell({ _tag: "Send", text: "Check the layout." });
      yield* receive(task);
      yield* world.settle;
      expect(yield* world.runs).toMatchObject([{ state: "running" }, { state: "queued" }]);
      expect(yield* starts).toEqual([]);
      yield* world.agent((provider, thread) => provider.end(thread, { state: "completed" }));
      expect(yield* world.runs).toMatchObject([{ state: "ended" }, { state: "running" }]);
      expect(yield* starts).toEqual([{ taskId: task.id, conversationId: mate }]);
    }),
);
