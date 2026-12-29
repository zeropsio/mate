import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  type CommandResult,
  ConversationId,
  type MateTaskMessage,
  type RejectionReason,
  runId,
} from "@t3tools/contracts";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as FetchHttpClient from "effect/http/FetchHttpClient";

import * as ServerConfig from "../config.ts";
import type { Command } from "../engine/domain/command.ts";
import { MateEngine, type ConversationView } from "../engine/MateEngine.ts";
import { MessagePictures } from "../engine/ports.ts";
import { inertMateEngine } from "../engine/testing/inertEngine.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { ProviderInstances } from "../spi/providerInstances.ts";
import { ProviderRuntimeEventBus } from "../spi/ProviderRuntimeEventBus.ts";
import { ZeropsAgentAuth } from "./ZeropsAgentAuth.ts";
import { ZeropsAutomation } from "./ZeropsAutomation.ts";
import { ZeropsCommitAuthor } from "./ZeropsCommitAuthor.ts";
import { ZeropsMateKey } from "./ZeropsMateKey.ts";
import { ZeropsMateOwner } from "./ZeropsMateOwner.ts";
import { ZeropsMateState } from "./ZeropsMateState.ts";
import { ZeropsProjectSigners } from "./ZeropsProjectSigners.ts";
import { ZeropsStandUpReceipt } from "./ZeropsStandUpReceipt.ts";
import * as ZeropsTaskLedger from "./ZeropsTaskLedger.ts";
import { make, TASKS_CONVERSATION_ID } from "./ZeropsTasks.ts";
import { ZeropsWorkingCopy, type WorkingCopiesHeld } from "./ZeropsWorkingCopy.ts";

const conversationId = ConversationId.make(TASKS_CONVERSATION_ID);
const comment = (id: string): MateTaskMessage => ({
  id: `comment:${id}`,
  from: "comment",
  author: null,
  text: "Make it blue.",
});
const change = { number: 3, branch: "mate/P_ROBOT/3" };

/** The Mate's tasks, task-2 worked last; how the engine answers a Send and what a move reaches. */
const tasks = (moves: WorkingCopiesHeld = { missed: [], unlisted: false }) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "zerops-tasks-" });
    const rig = {
      refuses: undefined as RejectionReason | undefined,
      sent: [] as Array<{ readonly id: string; readonly context: string }>,
      moved: 0,
    };
    const view = {
      conversationId,
      activeRun: null,
      queued: [],
      openRequests: [],
      lastEnded: {
        id: runId(conversationId, 2),
        principal: { kind: "task", taskId: "task-2" },
        end: { kind: "completed" },
        startedAt: 1,
        endedAt: 2,
      },
      pausedUntil: null,
      lastAgent: null,
    } as unknown as ConversationView;
    const engine = Layer.succeed(MateEngine, {
      ...inertMateEngine,
      conversation: (id: ConversationId) =>
        Effect.succeed(id === conversationId ? view : undefined),
      conversations: Effect.succeed({ views: [view], unread: [], complete: true }),
      runOf: () => Effect.succeed({ end: { kind: "completed" } } as never),
      deliver: (_id: ConversationId, command: Command, id: string) =>
        Effect.sync((): CommandResult => {
          if (rig.refuses !== undefined)
            return { _tag: "Rejected", rejection: { reason: rig.refuses } };
          if (command._tag === "Send")
            rig.sent.push({ id, context: (command.context ?? []).join("\n") });
          return { _tag: "Accepted", seq: 1 };
        }),
    });
    const services = Layer.mergeAll(
      engine,
      Layer.mock(ZeropsAutomation)({}),
      Layer.mock(ProviderInstances)({}),
      Layer.mock(ZeropsStandUpReceipt)({}),
      Layer.mock(ProviderRuntimeEventBus)({ version: "2.16", events: Stream.empty }),
      Layer.mock(ZeropsCommitAuthor)({}),
      Layer.mock(ZeropsWorkingCopy)({
        hold: () =>
          Effect.sync(() => {
            rig.moved += 1;
            return moves;
          }),
      }),
      Layer.mock(ZeropsMateState)({
        current: Effect.succeed({ changes: [{ number: 3, repos: [{ repo: "appdev" }] }] } as never),
      }),
      Layer.mock(ZeropsAgentAuth)({}),
      Layer.mock(ZeropsProjectSigners)({}),
      Layer.mock(ZeropsMateOwner)({}),
      Layer.mock(ZeropsMateKey)({}),
      FetchHttpClient.layer,
      SecureRandom.layerWebCrypto,
      Layer.mock(ServerSettingsService)({}),
      Layer.mock(MessagePictures)({}),
      ZeropsTaskLedger.layer,
    ).pipe(
      Layer.provideMerge(ServerConfig.layerTest(process.cwd(), baseDir)),
      Layer.provideMerge(NodeServices.layer),
    );
    const context = yield* Layer.build(services);
    const link = yield* Effect.flatMap(make, (made) =>
      made.open(
        () => Effect.void,
        () => Effect.void,
      ),
    ).pipe(Effect.provide(context));
    return { rig, hear: (id: string) => link.message("task-1", comment(id), change) };
  });

// witness: apps/server/src/zerops/ZeropsTasks.ts | if (unkept !== undefined) → if (false)
it.effect(
  "RH-UPDATECOMMENT: A comment told while the Mate drains for an update is unrecorded, so HQ keeps it and its next telling reaches the agent, while one its conversation refuses for good is recorded; breaks: a person's comment is lost to an update, or a refused one is told on every link",
  () =>
    Effect.gen(function* () {
      const { rig, hear } = yield* tasks();
      rig.refuses = "unknown";
      assert.strictEqual(yield* hear("7"), "unrecorded");
      rig.refuses = undefined;
      assert.strictEqual(yield* hear("7"), "recorded");
      assert.deepStrictEqual(
        rig.sent.map(({ id }) => id),
        ["task-message:comment:7"],
      );
      // The retelling still says where its work goes on, though the first one moved the copies.
      assert.include(rig.sent[0]!.context, "on this task's own change now");
      assert.strictEqual(rig.moved, 1);
      rig.refuses = "archived";
      assert.strictEqual(yield* hear("8"), "recorded");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsTaskLedger.ts | left: entry.workingCopiesLeft, at → left: undefined, at
it.effect(
  "RH-PARTIALCOPY: A comment whose change a working copy could not be put on still reaches the agent, and neither it nor the next one says the copy is on that change, nor moves the copies again; breaks: the agent delivers a follow-up from another task's work, or its own work is laid aside",
  () =>
    Effect.gen(function* () {
      const { rig, hear } = yield* tasks({ missed: ["apidev"], unlisted: false });
      assert.deepStrictEqual([yield* hear("7"), yield* hear("8")], ["recorded", "recorded"]);
      assert.strictEqual(rig.sent.length, 2);
      for (const { context } of rig.sent) assert.notInclude(context, "own change now");
      assert.strictEqual(rig.moved, 1);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsTaskLedger.ts | holds.left?.missed.includes(host) !== true; → holds.left?.missed.length === 0;
it("RH-NEWFILES: New files count as a task's own on every dev service its work started clean on, not on the one left as it was, nor on any where none was listed or another task was put last; breaks: one copy that did not move hides new files left undelivered on the others", () => {
  const on = (holds: ZeropsTaskLedger.WorkingCopyHeld) =>
    ["appdev", "apidev"].filter(ZeropsTaskLedger.startedClean(holds, "task-1"));
  const left = { missed: ["apidev"], unlisted: false };
  assert.deepStrictEqual(on({ taskId: "task-1", left }), ["appdev"]);
  assert.deepStrictEqual(on({ taskId: "task-1", left: { missed: [], unlisted: true } }), []);
  assert.deepStrictEqual(on({ taskId: "task-2", left }), []);
});
