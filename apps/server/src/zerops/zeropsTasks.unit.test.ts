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
  rigWork: ReadonlyArray<string> = [],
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
        undelivered: () => Effect.succeed({ where: rigWork, unread: [] }),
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

// witness: apps/server/src/zerops/ZeropsTasks.ts | unstarted?.take !== number → true
it.effect(
  "RH-RETRY-UNSTARTED: Try again on a task that failed before its brief started starts that brief, once and without its own words, and a comment there is heard after the brief; where it fails again, HQ hears the message was refused and why, each also after a restart; breaks: the person presses Try again and nothing happens until they stop the task",
  () =>
    Effect.gen(function* () {
      for (const id of ["task-retry:2", "comment-9"]) {
        const world = yield* makeEngineWorld({ driver: "codex" });
        yield* world.boot;
        const engine = yield* world.engine;
        const sent: Array<readonly [string, unknown]> = [];
        const live: MateEngine["Service"] = {
          ...engine,
          deliver: (conversation, command, commandId, principal) => {
            if (command._tag === "Send") sent.push([commandId, principal]);
            return engine.deliver(conversation, command, commandId, principal);
          },
        };
        const first = yield* tasks(undefined, live);
        assert.strictEqual(yield* first.link.receive(assignment, 41), "retry");
        first.rig.claim = "claimed";
        first.rig.settled = false;
        yield* first.link.receive(assignment, 41);
        const { rig, link } = yield* tasks(undefined, live, first.baseDir);
        const tell = (messageId: string) =>
          link.message(
            assignment.id,
            { id: messageId, from: "comment", author: null, text: "Again." },
            undefined,
            41,
          );
        const said = () =>
          rig.reports.map(({ state, take, messages }) => [state, take, messages?.[0]]);
        rig.settled = false;
        const early = { id: `${id}-early`, outcome: "refused" };
        assert.deepStrictEqual(
          [yield* tell(early.id), said()],
          ["recorded", [["failed", 41, early]]],
        );
        rig.settled = true;
        // Told again, it is answered again and starts nothing.
        assert.strictEqual(yield* tell(early.id), "recorded");
        assert.deepStrictEqual([said().at(-1), sent], [["failed", 41, early], []]);
        assert.deepStrictEqual(rig.reports[1]?.detail, first.rig.reports[0]?.detail);

        assert.deepStrictEqual([yield* tell(id), yield* tell(id)], ["recorded", "recorded"]);
        assert.isFalse(
          said().some(
            ([, , answer]) =>
              typeof answer === "object" && answer.id === id && answer.outcome === "refused",
          ),
        );
        if (id !== "comment-9") assert.strictEqual(rig.reports[2]?.state, "accepted");
        const giving = { kind: "task", taskId: assignment.id, take: 41 };
        assert.deepStrictEqual(sent, [
          [`task:task-3:take:41:${id}`, giving],
          ...(id === "comment-9" ? [["task-message:comment-9", giving] as const] : []),
        ]);
        assert.deepStrictEqual(rig.claims, []);
        yield* world.kill;
      }
      const { rig, link } = yield* tasks();
      rig.claim = "claimed";
      rig.refuses = "archived";
      yield* link.receive(assignment, 41);
      yield* link.stop(
        { type: "task-stop", taskId: assignment.id, reason: "Stopped", take: 41 },
        () => Effect.succeed(true),
      );
      rig.refuses = undefined;
      yield* link.message(assignment.id, comment("7"), undefined, 41);
      assert.deepStrictEqual(rig.sent, []);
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

// witness: apps/server/src/zerops/ZeropsTasks.ts | entry?.claims?.includes(number) === true → entry?.claims?.includes(number) === undefined
it.effect(
  "RH-CLAIM-COMMENT: A comment on a Mate's first task, told while that task's claim has no answer, stays with HQ until the brief has started; breaks: the comment is acknowledged and no agent ever reads it",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const { rig, link } = yield* tasks(undefined, yield* world.engine);
      assert.strictEqual(yield* link.receive(assignment, 41), "retry");
      const tell = link.message(assignment.id, comment("7"), undefined, 41);
      assert.strictEqual(yield* tell, "unrecorded");
      assert.deepStrictEqual(rig.reports, []);
      rig.claim = "claimed";
      yield* link.receive(assignment, 41);
      assert.strictEqual(yield* tell, "recorded");
      yield* world.kill;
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

/** The tasks' conversation at rest, task-1's giving `take` ended last, read at `seq`. */
const endedView = (take: number | undefined, seq: number) =>
  ({
    conversationId,
    seq,
    activeRun: null,
    queued: [],
    openRequests: [],
    lastEnded: {
      id: runId(conversationId, 3),
      principal: { kind: "task", taskId: "task-1", ...(take === undefined ? {} : { take }) },
      end: { kind: "completed" },
      startedAt: 0,
      endedAt: 0,
    },
    pausedUntil: null,
    lastAgent: null,
  }) as unknown as ConversationView;

/** An engine with only that conversation, which accepts every word but what `refuses` says. */
const engineAt = (desk: {
  view: ConversationView;
  refuses?: RejectionReason;
  readonly sent: string[];
}) => ({
  ...inertMateEngine,
  assignAgent: () => Effect.succeed(true),
  conversation: () => Effect.sync(() => desk.view),
  conversations: Effect.sync(() => ({ views: [desk.view], unread: [], complete: true })),
  deliver: (_: ConversationId, _command: Command, id: string) =>
    Effect.sync((): CommandResult => {
      desk.sent.push(id);
      return desk.refuses === undefined
        ? { _tag: "Accepted", seq: 5, runId: runId(conversationId, 4) }
        : { _tag: "Rejected", rejection: { reason: desk.refuses } };
    }),
});
const deskAt = (view: ConversationView) => ({
  view,
  sent: [] as string[],
  refuses: undefined as unknown as RejectionReason,
});

// witness: apps/server/src/zerops/ZeropsTasks.ts | (heard.refused || (ended && (heard.seq ?? 0) <= seq)) → (heard.refused || ended)
it.effect(
  "RH-ANSWERED: A report names each numbered follow-up by its id: worked once the task ended after hearing it, refused as soon as the conversation turned it away, each told again after a restart without a second Send; breaks: HQ never learns that a person's message was refused, or takes one for worked before the agent read it",
  () =>
    Effect.gen(function* () {
      const desk = deskAt(endedView(41, 4));
      const first = yield* tasks(undefined, engineAt(desk));
      const answers = (rig: typeof first.rig) => rig.reports.at(-1)?.messages;
      assert.strictEqual(yield* first.hear("7"), "recorded");
      const unread = answers(first.rig);
      desk.view = endedView(41, 5);
      yield* first.hear("7");
      const worked = answers(first.rig);
      desk.refuses = "archived";
      assert.strictEqual(yield* first.hear("8"), "recorded");
      desk.refuses = undefined as unknown as RejectionReason;
      desk.sent.length = 0;
      const again = yield* tasks(undefined, engineAt(desk), first.baseDir);
      yield* again.hear("8");
      assert.deepStrictEqual(
        {
          unread,
          worked,
          again: answers(again.rig),
          sent: desk.sent.filter((id) => id.includes("comment")),
        },
        {
          unread: undefined,
          worked: [{ id: "comment:7", outcome: "worked" }],
          again: [
            { id: "comment:7", outcome: "worked" },
            { id: "comment:8", outcome: "refused" },
          ],
          sent: [],
        },
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsTasks.ts | const raised = message.id.startsWith(RETRY_MESSAGE) ? limits : undefined; → const raised = undefined;
it.effect(
  "RH-RAISED: Try again on a task its minutes stopped is refused while the limits it comes with are still behind it, and goes on once they are raised, and a comment never brings limits; breaks: an Owner raises the limit, presses Try again, and it fails again",
  () =>
    Effect.gen(function* () {
      const ended = endedView(41, 5);
      const desk = deskAt({
        ...ended,
        lastEnded: { ...ended.lastEnded, endedAt: 2 * 60 * 60_000 },
      } as ConversationView);
      const { link, rig } = yield* tasks(undefined, engineAt(desk));
      const retry = (id: string): MateTaskMessage => ({ ...comment(id), id: `task-retry:${id}` });
      const hear = (message: MateTaskMessage, minutes: number) =>
        link.message("task-1", message, change, 41, { minutes, costUsd: null });
      const counted = () => desk.sent.filter((id) => id.startsWith("task-message:"));
      // Its two hours are counted as its first word is heard.
      yield* hear(comment("6"), 60);
      desk.sent.length = 0;
      yield* hear(retry("1"), 60);
      assert.deepStrictEqual(counted(), []);
      assert.strictEqual(rig.reports.at(-1)?.detail?.includes("60"), true);
      yield* hear(comment("7"), 180);
      assert.deepStrictEqual(counted(), []);
      yield* hear(retry("2"), 90);
      assert.deepStrictEqual(counted(), []);
      assert.strictEqual(rig.reports.at(-1)?.detail?.includes("90"), true);
      yield* hear(retry("3"), 180);
      assert.deepStrictEqual(counted(), ["task-message:task-retry:3"]);
      assert.notInclude(JSON.stringify(rig.reports.at(-1)), "90");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsTasks.ts | (raised ? undefined : kept.limitHit) ?? → kept.limitHit ??
it.effect(
  "RH-RAISED-UNSTARTED: Try again on a task given anew that its spent minutes kept from starting is refused while the limits it comes with are still behind it, and starts its brief once they are raised; breaks: an Owner raises the limit, presses Try again, and it fails again",
  () =>
    Effect.gen(function* () {
      const ended = endedView(41, 5);
      const desk = deskAt({
        ...ended,
        lastEnded: { ...ended.lastEnded, endedAt: 2 * 60 * 60_000 },
      } as ConversationView);
      const { link, rig, hear } = yield* tasks(undefined, engineAt(desk));
      rig.claim = "claimed";
      // Its two hours are counted as its first word is heard.
      yield* hear("6");
      yield* link.receive({ ...assignment, id: "task-1" }, 42);
      assert.strictEqual(rig.reports.at(-1)?.detail?.includes("60"), true);
      desk.sent.length = 0;
      const retry = (id: string, minutes: number) =>
        link.message("task-1", { ...comment(id), id: `task-retry:${id}` }, change, 42, {
          minutes,
          costUsd: null,
        });
      const briefs = () => desk.sent.filter((id) => id.startsWith("task:"));
      yield* retry("1", 90);
      assert.deepStrictEqual(briefs(), []);
      assert.strictEqual(rig.reports.at(-1)?.detail?.includes("90"), true);
      yield* retry("2", 180);
      assert.deepStrictEqual(briefs(), ["task:task-1:take:42:task-retry:2"]);
      assert.strictEqual(rig.reports.at(-1)?.state, "accepted");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsTasks.ts | if (run === undefined && number !== undefined && message.id.startsWith(RETRY_MESSAGE)) → if (false)
it.effect(
  "RH-RETRY-UNKNOWN: Try again on a task this Mate knows nothing of is refused with the reason, and a comment on it is left alone; breaks: HQ waits for its answer for ever, and the schedule the task came of makes no run",
  () =>
    Effect.gen(function* () {
      const desk = deskAt(endedView(41, 5));
      const { link, rig } = yield* tasks(undefined, engineAt(desk));
      assert.strictEqual(yield* link.message("task-9", comment("7"), undefined, 41), "recorded");
      assert.deepStrictEqual(rig.reports, []);
      const retry = { ...comment("8"), id: "task-retry:8" };
      assert.strictEqual(yield* link.message("task-9", retry, undefined, 41), "recorded");
      assert.deepStrictEqual(desk.sent, []);
      assert.deepStrictEqual(rig.reports, [
        {
          taskId: "task-9",
          take: 41,
          state: "failed",
          detail: "It has nothing left of this task to go on with.",
          messages: [{ id: "task-retry:8", outcome: "refused" }],
        },
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsTasks.ts | if (held !== undefined && run !== undefined && takeOf(run.principal) === number) { → if (false) {
it.effect(
  "RH-RETRY-CUT: Try again whose brief the agent got as the Mate went down, before its answer was kept, is answered by that start when HQ tells it again, and a later one is heard as its own; breaks: the agent is told to try the task again while it works it",
  () =>
    Effect.gen(function* () {
      const world = yield* makeEngineWorld({ driver: "codex" });
      yield* world.boot;
      const engine = yield* world.engine;
      const sent: string[] = [];
      let cut = "";
      const live: MateEngine["Service"] = {
        ...engine,
        deliver: (conversation, command, commandId, principal) =>
          Effect.gen(function* () {
            if (command._tag !== "Send")
              return yield* engine.deliver(conversation, command, commandId, principal);
            sent.push(commandId);
            const result = yield* engine.deliver(conversation, command, commandId, principal);
            if (cut === "") return result;
            // The Mate dies here: nothing after the agent's Send is kept.
            return yield* Effect.die(cut);
          }),
      };
      const first = yield* tasks(undefined, live);
      assert.strictEqual(yield* first.link.receive(assignment, 41), "retry");
      first.rig.claim = "claimed";
      first.rig.settled = false;
      yield* first.link.receive(assignment, 41);
      first.rig.settled = true;
      assert.deepStrictEqual(sent, []);
      const retry = (link: typeof first.link, id: string) =>
        link.message(
          assignment.id,
          { id: `task-retry:${id}`, from: "comment", author: null, text: "Again." },
          undefined,
          41,
        );
      cut = "down";
      yield* Effect.exit(retry(first.link, "1"));
      cut = "";
      const { rig, link } = yield* tasks(undefined, live, first.baseDir);
      const brief = ["task:task-3:take:41:task-retry:1"];
      assert.strictEqual(yield* retry(link, "1"), "recorded");
      assert.deepStrictEqual(sent, brief);
      assert.notStrictEqual(rig.reports.at(-1)?.messages?.[0]?.outcome, "refused");
      yield* retry(link, "2");
      assert.deepStrictEqual(sent, [...brief, "task-message:task-retry:2"]);
      yield* world.kill;
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsTasks.ts | if (!recorded) → if (false)
it.effect(
  "RH-ANSWERKEPT: A follow-up whose answer the Mate could not keep on its disk is left owed, and is recorded when HQ tells it again; breaks: HQ drops a message whose answer the Mate forgets at its next restart",
  () =>
    Effect.gen(function* () {
      const desk = deskAt(endedView(41, 5));
      const { baseDir, hear, rig } = yield* tasks(undefined, engineAt(desk));
      const fs = yield* FileSystem.FileSystem;
      const kept = baseDir + "/userdata/automated-tasks.json";
      yield* fs.makeDirectory(kept, { recursive: true });
      const unkept = yield* hear("7");
      yield* fs.remove(kept, { recursive: true });
      assert.deepStrictEqual([unkept, yield* hear("7")], ["unrecorded", "recorded"]);
      assert.deepStrictEqual(rig.reports.at(-1)?.messages, [
        { id: "comment:7", outcome: "worked" },
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsTasks.ts | (own === undefined && entry?.claims?.includes(take) !== true) → false
it.effect(
  "RH-UNNUMBEREDRUN: A run started before HQ numbered its givings hears that giving's follow-up and stop; breaks: after the update a person can neither write to the task at work nor stop it",
  () =>
    Effect.gen(function* () {
      const desk = deskAt(endedView(undefined, 5));
      const { link, rig } = yield* tasks(undefined, engineAt(desk));
      assert.strictEqual(yield* link.message("task-1", comment("7"), change, 41), "recorded");
      assert.include(desk.sent, "task-message:comment:7");
      yield* link.stop({ type: "task-stop", taskId: "task-1", reason: "Stopped", take: 41 }, () =>
        Effect.succeed(true),
      );
      assert.strictEqual(rig.reports.at(-1)?.state, "stopped");
      assert.isDefined(rig.reports.at(-1)?.conversationId);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsTasks.ts | const take = takeOf(run.principal) ?? number; → const take = takeOf(run.principal);
it.effect(
  "RH-UNNUMBEREDANSWER: A run from before HQ numbered its givings answers a follow-up, a Retry and a stop with the number they came with, also after a restart; breaks: HQ never learns what became of a person's message, and must go on taking words that name no giving",
  () =>
    Effect.gen(function* () {
      const desk = deskAt(endedView(undefined, 5));
      const first = yield* tasks(undefined, engineAt(desk));
      yield* first.link.message("task-1", comment("7"), change, 41);
      const answered = { take: 41, messages: [{ id: "comment:7", outcome: "worked" as const }] };
      assert.deepInclude(first.rig.reports.at(-1), answered);
      const again = yield* tasks(undefined, engineAt(desk), first.baseDir);
      yield* again.link.message("task-1", comment("7"), change, 41);
      assert.deepInclude(again.rig.reports.at(-1), answered);
      const failed = endedView(undefined, 5);
      const retried = yield* tasks(
        undefined,
        engineAt(
          deskAt({
            ...failed,
            lastEnded: {
              ...failed.lastEnded,
              end: { kind: "failed", class: "provider", words: "It broke." },
            },
          } as unknown as ConversationView),
        ),
      );
      const retry = { ...comment("1"), id: "task-retry:1" };
      yield* retried.link.message("task-1", retry, undefined, 41);
      assert.deepInclude(retried.rig.reports.at(-1), {
        state: "failed",
        take: 41,
        messages: [{ id: "task-retry:1", outcome: "worked" }],
      });
      const stopped = yield* tasks(undefined, engineAt(desk));
      yield* stopped.link.stop(
        { type: "task-stop", taskId: "task-1", reason: "Stopped", take: 41 },
        () => Effect.succeed(true),
      );
      assert.deepInclude(stopped.rig.reports.at(-1), { state: "stopped", take: 41 });
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsTasks.ts | : crewsLetGo(frame.taskId, frame.take); → : Effect.succeed(true);
it.effect(
  "RH-STOP-CREW: A numbered stop of an automated task has the Mate's crews let go of that giving, and stays owed until they did; breaks: the Board says stopped while a crew works on and spends",
  () =>
    Effect.gen(function* () {
      const { link, rig } = yield* tasks(undefined, engineAt(deskAt(endedView(41, 5))));
      const asked: unknown[] = [];
      const stop = (letGo: boolean) =>
        link.stop({ type: "task-stop", taskId: "task-1", reason: "Stopped", take: 41 }, (...of) =>
          Effect.sync(() => {
            asked.push(of);
            return letGo;
          }),
        );
      assert.deepStrictEqual([yield* stop(false), rig.reports.length], [false, 0]);
      assert.deepStrictEqual([yield* stop(true), rig.reports.at(-1)?.state], [true, "stopped"]);
      assert.deepStrictEqual(asked, [
        ["task-1", 41],
        ["task-1", 41],
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsTasks.ts | ((ended.endedAt ?? 0) >= bootAt || ended.id === due) && → (ended.endedAt ?? 0) >= bootAt &&
it.live(
  "RH-DELIVER-AGAIN: The word to deliver a task's work, refused while the Mate drains for an update, is told again by the updated Mate, once; breaks: work an update interrupted at its end stays undelivered and nobody tells the agent",
  () =>
    Effect.gen(function* () {
      const desk = deskAt(endedView(41, 5));
      const told = () => desk.sent.filter((id) => id.startsWith("task-deliver:")).length;
      const until = (done: Effect.Effect<boolean>) =>
        Effect.gen(function* () {
          for (let tried = 0; tried < 200; tried += 1) {
            if (yield* done) return true;
            yield* Effect.sleep(5);
          }
          return false;
        });
      const fs = yield* FileSystem.FileSystem;
      const baseDir = yield* Effect.gen(function* () {
        const before = yield* tasks(undefined, engineAt(desk), yield* fs.makeTempDirectoryScoped());
        yield* before.hear("7");
        return before.baseDir;
      });
      const kept = fs
        .readFileString(baseDir + "/userdata/automated-tasks.json")
        .pipe(Effect.orElseSucceed(() => ""));
      const now = yield* Effect.clockWith((clock) => clock.currentTimeMillis);
      desk.view = {
        ...desk.view,
        lastEnded: { ...desk.view.lastEnded!, endedAt: now + 60_000 },
      } as ConversationView;
      desk.refuses = "unknown";
      yield* tasks(undefined, engineAt(desk), baseDir, ["appdev"]).pipe(
        Effect.andThen(until(Effect.map(kept, (text) => text.includes("deliverDue")))),
        Effect.scoped,
      );
      const drained = told();
      desk.view = {
        ...desk.view,
        lastEnded: { ...desk.view.lastEnded!, endedAt: 0 },
      } as ConversationView;
      desk.refuses = undefined as unknown as RejectionReason;
      yield* tasks(undefined, engineAt(desk), baseDir, ["appdev"]).pipe(
        Effect.andThen(until(Effect.map(kept, (text) => text.includes("nudgeRun")))),
        Effect.scoped,
      );
      const updated = told();
      yield* tasks(undefined, engineAt(desk), baseDir, ["appdev"]).pipe(
        Effect.andThen(Effect.sleep(50)),
        Effect.scoped,
      );
      assert.deepStrictEqual([drained, updated, told()], [1, 2, 2]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
