import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  type CommandResult,
  ConversationId,
  type MateTaskMessage,
  type MateTaskReport,
  type MateTask,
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
import { makeEngineWorld } from "../engine/testing/pump/engineWorld.ts";
import { DeliveryUnrecorded, MateEngine, type ConversationView } from "../engine/MateEngine.ts";
import { MessagePictures, TakenTasks } from "../engine/ports.ts";
import { inertMateEngine } from "../engine/testing/inertEngine.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { ProviderInstances } from "../spi/providerInstances.ts";
import { ProviderRuntimeEventBus } from "../spi/ProviderRuntimeEventBus.ts";
import { ZeropsLogins, unavailable } from "./ZeropsLogins.ts";
import { memorySignInStore, ZeropsSignIns } from "./zeropsSignIns.ts";
import { ZeropsAgentAuth } from "./ZeropsAgentAuth.ts";
import { ZeropsAutomation, AUTOMATED_MODEL_SELECTION } from "./ZeropsAutomation.ts";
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
const tasks = (
  moves: WorkingCopiesHeld = { missed: [], unlisted: false },
  live?: MateEngine["Service"],
  restartFrom?: string,
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const baseDir = restartFrom ?? (yield* fs.makeTempDirectoryScoped({ prefix: "zerops-tasks-" }));
    const rig = {
      refuses: undefined as RejectionReason | undefined,
      sent: [] as Array<{ readonly id: string; readonly context: string }>,
      moved: 0,
      assigned: 0,
      settled: true,
      claims: [] as number[],
      claim: "unknown" as "claimed" | "over" | "unknown",
      reports: [] as MateTaskReport[],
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
      assignAgent: () => Effect.sync(() => ++rig.assigned > 0),
      conversation: (id: ConversationId) =>
        Effect.succeed(id === conversationId ? view : undefined),
      conversations: Effect.succeed({ views: [view], unread: [], complete: true }),
      runOf: (find) =>
        Effect.succeed(
          "taskId" in find && find.taskId === "task-1"
            ? ({
                principal: { kind: "task", taskId: "task-1" },
                end: { kind: "completed" },
              } as never)
            : undefined,
        ),
      deliver: (_id: ConversationId, command: Command, id: string) =>
        Effect.sync((): CommandResult => {
          if (rig.refuses !== undefined)
            return { _tag: "Rejected", rejection: { reason: rig.refuses } };
          if (command._tag === "Send")
            rig.sent.push({ id, context: (command.context ?? []).join("\n") });
          return { _tag: "Accepted", seq: 1 };
        }),
      ...live,
    });
    const services = Layer.mergeAll(
      engine,
      Layer.mock(TakenTasks)({
        claim: (_, { take }) =>
          Effect.sync(() => {
            rig.claims.push(take);
            return rig.claim;
          }),
      }),
      Layer.mock(ZeropsAutomation)({
        automated: Effect.succeed(true),
        keySet: Effect.succeed(true),
        modelSelection: Effect.succeed(AUTOMATED_MODEL_SELECTION),
      }),
      Layer.mock(ProviderInstances)({
        providers: Effect.succeed([
          {
            ...AUTOMATED_MODEL_SELECTION,
            driver: "opencode",
            enabled: true,
            installed: true,
            status: "ready",
            models: [{}],
            auth: { status: "authenticated" },
          },
        ] as never),
      }),
      Layer.mock(ZeropsStandUpReceipt)({ settled: Effect.sync(() => rig.settled) }),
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
      Layer.effect(ZeropsSignIns, memorySignInStore()),
      Layer.effect(ZeropsLogins, unavailable),
      Layer.mock(ZeropsAgentAuth)({ changes: Stream.empty }),
      Layer.mock(ZeropsProjectSigners)({ changes: Stream.empty }),
      Layer.mock(ZeropsMateOwner)({}),
      Layer.mock(ZeropsMateKey)({}),
      FetchHttpClient.layer,
      SecureRandom.layerWebCrypto,
      Layer.mock(ServerSettingsService)({}),
      Layer.mock(MessagePictures)({ release: () => Effect.void }),
      ZeropsTaskLedger.layer,
    ).pipe(
      Layer.provideMerge(ServerConfig.layerTest(process.cwd(), baseDir)),
      Layer.provideMerge(NodeServices.layer),
    );
    const context = yield* Layer.build(services);
    const link = yield* Effect.flatMap(make, (made) =>
      made.open(
        (report) =>
          Effect.sync(() => {
            rig.reports.push(report);
          }),
        () => Effect.void,
      ),
    ).pipe(Effect.provide(context));
    return {
      baseDir,
      rig,
      link,
      hear: (id: string) => link.message("task-1", comment(id), change),
    };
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

const assignment: MateTask = {
  id: "task-3",
  body: "Fit the menu.",
  source: { kind: "board", putBy: "user-1", title: "Menu" },
  limits: { minutes: 60, costUsd: null },
};

// witness: apps/server/src/zerops/ZeropsTasks.ts | refused(detail, asked ? "failed" : "declined") → refused(detail)
it.effect(
  "RH-CLAIM-BUSY: A Mate still setting up declines a fresh assignment but repeats a claim after restart before reporting failure",
  () =>
    Effect.gen(function* () {
      const first = yield* tasks();
      first.rig.settled = false;
      first.rig.claim = "claimed";
      yield* first.link.receive(assignment, 40);
      assert.deepStrictEqual(
        first.rig.reports.map(({ state, take }) => [state, take]),
        [["declined", 40]],
      );
      assert.deepStrictEqual(first.rig.claims, []);
      assert.deepStrictEqual([first.rig.assigned, first.rig.moved, first.rig.sent], [0, 0, []]);

      first.rig.settled = true;
      first.rig.claim = "unknown";
      const fs = yield* FileSystem.FileSystem;
      const file = first.baseDir + "/userdata/automated-tasks.json";
      yield* fs.makeDirectory(file, { recursive: true });
      assert.strictEqual(yield* first.link.receive(assignment, 41), "retry");
      assert.deepStrictEqual(first.rig.claims, []);
      yield* fs.remove(file, { recursive: true });
      assert.strictEqual(yield* first.link.receive(assignment, 41), "retry");
      assert.deepStrictEqual(first.rig.claims, [41]);
      const { rig, link } = yield* tasks(undefined, undefined, first.baseDir);
      rig.settled = false;
      assert.strictEqual(yield* link.receive(assignment, 41), "retry");
      assert.deepStrictEqual(rig.reports, []);
      rig.claim = "claimed";
      yield* link.receive(assignment, 41);
      rig.claim = "over";
      yield* link.receive(assignment, 41);
      yield* link.receive(assignment, 42);
      assert.deepStrictEqual(rig.claims, [41, 41, 41]);
      assert.deepStrictEqual(
        rig.reports.map(({ state, take }) => [state, take]),
        [
          ["failed", 41],
          ["declined", 42],
        ],
      );
      assert.deepStrictEqual([rig.assigned, rig.moved, rig.sent], [0, 0, []]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsTasks.ts | if (claim !== "claimed") → if (claim === "over")
it.effect(
  "RH-CLAIM: An expired or unanswered assignment leaves the agent and working copies alone until HQ confirms the claim",
  () =>
    Effect.gen(function* () {
      const { rig, link } = yield* tasks();
      yield* link.receive(assignment, 41);
      rig.claim = "over";
      yield* link.receive(assignment, 41);
      assert.deepStrictEqual([rig.assigned, rig.moved, rig.sent, rig.reports], [0, 0, [], []]);
      rig.claim = "claimed";
      rig.refuses = "unknown";
      assert.strictEqual(yield* link.receive(assignment, 42), "retry");
      rig.refuses = "archived";
      yield* link.receive(assignment, 42);
      assert.deepStrictEqual(
        rig.reports.map(({ state, take }) => [state, take]),
        [["failed", 42]],
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsTasks.ts | const principal = principalOf(task.id, number); → const principal = principalOf(task.id);
it.effect(
  "RH-CLAIM-REPLAY: After restart the same assignment finds its one run and reports its original number without the ledger",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const attempts: string[] = [];
      for (const recorded of [false, true]) {
        const engine = yield* world.engine;
        const first = yield* tasks(undefined, {
          ...engine,
          deliver: (conversation, command, id, principal) =>
            Effect.gen(function* () {
              if (command._tag !== "Send")
                return yield* engine.deliver(conversation, command, id, principal);
              attempts.push(id);
              if (recorded) yield* engine.deliver(conversation, command, id, principal);
              return yield* new DeliveryUnrecorded({
                conversationId: conversation,
                message: "No receipt",
              });
            }),
        });
        first.rig.claim = "claimed";
        assert.strictEqual(yield* first.link.receive(assignment, 41), "retry");
        assert.deepStrictEqual(first.rig.reports, []);
        yield* world.kill;
        yield* world.boot;
      }
      assert.lengthOf(attempts, 2);
      assert.strictEqual(attempts[0], attempts[1]);
      const again = yield* tasks(undefined, yield* world.engine);
      yield* again.link.stop(
        { type: "task-stop", taskId: assignment.id, reason: "Released", take: 40 },
        () => Effect.succeed(true),
      );
      yield* again.link.receive(assignment, 41);
      assert.deepStrictEqual(
        again.rig.reports.map((report) => report.take),
        [41],
      );
      assert.lengthOf(yield* world.runs, 1);
      yield* again.link.stop(
        { type: "task-stop", taskId: assignment.id, reason: "Stopped", take: 41 },
        () => Effect.succeed(true),
      );
      assert.deepStrictEqual(again.rig.reports.map(({ take, state }) => [take, state]).at(-1), [
        41,
        "stopped",
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
