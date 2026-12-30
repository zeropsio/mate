import * as NodeOS from "node:os";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import type { CanUseTool, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { expect, it } from "@effect/vitest";
import {
  ApprovalRequestId,
  ClaudeSettings,
  SessionId,
  ThreadId,
  type ProviderRuntimeEvent,
  type TurnHandle,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { ServerConfig } from "../../config.ts";
import { unreadFileOf } from "../../mateServing.ts";
import {
  makeClaudeAdapter,
  type ClaudeAdapterLiveOptions,
} from "../../provider/Layers/ClaudeAdapter.ts";
import type { ClaudeAdapterShape } from "../../provider/Services/ClaudeAdapter.ts";
import { ServerSettingsService } from "../../serverSettings.ts";
import { PLAN_IS_EMPTY, PLAN_IS_SEEN } from "../../provider/proposedPlan.ts";
import { ThreadToolPolicyRegistry } from "../../spi/threadToolPolicy.ts";
import { makeTranslator, type BridgeInput } from "../bridge/translate.ts";
import { makeToCore } from "./toCore.ts";

/** The SDK's messages, handed to the adapter one at a time as the case pushes them. */
const sdkFeed = () => {
  const queued: SDKMessage[] = [];
  let failure: Error | undefined;
  let wake: (() => void) | undefined;
  return {
    push: (message: SDKMessage) => {
      queued.push(message);
      wake?.();
    },
    /** The CLI dies: its stream breaks off. */
    fail: (error: Error) => {
      failure = error;
      wake?.();
    },
    iterator: (): AsyncIterator<SDKMessage> => ({
      next: async () => {
        while (queued.length === 0) {
          if (failure !== undefined) throw failure;
          await new Promise<void>((resolve) => (wake = resolve));
        }
        return { done: false, value: queued.shift()! };
      },
    }),
  };
};
const decodeClaudeSettings = Schema.decodeEffect(ClaudeSettings);
/** Claude's query, fed by the case: what it is sent and what it is asked to move to the background. */
const fakeQuery =
  (
    feed: ReturnType<typeof sdkFeed>,
    prompts: SDKUserMessage[],
    moved: string[] = [],
  ): NonNullable<ClaudeAdapterLiveOptions["createQuery"]> =>
  (input) => {
    void (async () => {
      for await (const sent of input.prompt) prompts.push(sent);
    })();
    return {
      usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: async () => ({
        session: {
          total_cost_usd: 0,
          total_api_duration_ms: 0,
          total_duration_ms: 0,
          total_lines_added: 0,
          total_lines_removed: 0,
          model_usage: {},
        },
        subscription_type: null,
        rate_limits_available: false,
        rate_limits: null,
        behaviors: null,
      }),
      setModel: async () => {},
      setPermissionMode: async () => {},
      setMaxThinkingTokens: async () => {},
      stopTask: async () => {},
      backgroundTasks: async (toolUseId) => {
        if (toolUseId !== undefined) moved.push(toolUseId);
        return true;
      },
      applyFlagSettings: async () => {},
      getContextUsage: async () => {
        throw new Error("not read here");
      },
      close: () => {},
      [Symbol.asyncIterator]: feed.iterator,
    };
  };
/** Lets the adapter's fibers take what was pushed. */
const settle = Effect.repeat(Effect.yieldNow, { times: 40 });
const adapterLayer = Layer.mergeAll(
  ServerConfig.layerTest(NodeOS.tmpdir(), { prefix: "claude-steer-" }),
  ServerSettingsService.layerTest(),
  ThreadToolPolicyRegistry.layer,
).pipe(Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)));
/** What the adapter tells, and a `tell` that hands it the CLI's words and answers once it handled them. */
const listening = Effect.fn(function* (
  adapter: ClaudeAdapterShape,
  feed: ReturnType<typeof sdkFeed>,
) {
  const events: ProviderRuntimeEvent[] = [];
  const handled = yield* Queue.unbounded<string>();
  yield* Stream.runForEach(adapter.streamEvents, (event) => {
    events.push(event);
    return event.type === "task.started"
      ? Queue.offer(handled, String(event.payload.taskId))
      : Effect.void;
  }).pipe(Effect.forkScoped);
  let told = 0;
  const tell = Effect.fn(function* (...messages: ReadonlyArray<SDKMessage>) {
    const last = `told-${(told += 1)}`;
    for (const message of messages) feed.push(message);
    feed.push(taskStarted(last, `toolu-${last}`, true));
    while ((yield* Queue.take(handled)) !== last);
  });
  return { events, tell };
});
/** The CLI's word on a command it was sent (`command_lifecycle`). */
const lifecycle = (command_uuid: string, state: string) =>
  ({
    type: "command_lifecycle",
    command_uuid,
    state,
    session_id: "native-1",
  }) as unknown as SDKMessage;
/** Claude Code registered a call's shell or helper as a task, in the foreground or not. */
const taskStarted = (task_id: string, tool_use_id: string, is_backgrounded: boolean) =>
  ({
    type: "system",
    subtype: "task_started",
    task_id,
    tool_use_id,
    description: "zcp deploy",
    task_type: "local_bash",
    is_backgrounded,
    uuid: `${task_id}-started`,
    session_id: "native-1",
  }) as unknown as SDKMessage;
/** The turn's end, as the CLI says it. */
const turnResult = {
  type: "result",
  subtype: "success",
  uuid: "res1",
  session_id: "native-1",
  is_error: false,
  num_turns: 1,
  result: "Deployed.",
  duration_ms: 1,
  duration_api_ms: 1,
  total_cost_usd: 0,
  usage: { input_tokens: 1, output_tokens: 1 },
  modelUsage: {},
  permission_denials: [],
} as unknown as SDKMessage;

// witness: apps/server/src/engine/bridge/translate.ts | ? event.payload.how → ? "answered"
it.live(
  "PU-QUESTION-END: The engine dismisses a question that Claude aborts as it opens and keeps an answer that arrives before the abort",
  () =>
    Effect.gen(function* () {
      let ask: CanUseTool | undefined;
      const feed = sdkFeed();
      const query = fakeQuery(feed, []);
      const adapter = yield* makeClaudeAdapter(yield* decodeClaudeSettings({}), {
        environment: { CLAUDE_CONFIG_DIR: "/nowhere/claude" },
        createQuery: (input) => {
          ask = input.options.canUseTool;
          return query(input);
        },
      });
      const threadId = ThreadId.make("question");
      const questions = yield* Queue.unbounded<ProviderRuntimeEvent>();
      yield* Stream.runForEach(adapter.streamEvents, (event) =>
        event.type === "user-input.requested" || event.type === "user-input.resolved"
          ? Queue.offer(questions, event)
          : Effect.void,
      ).pipe(Effect.forkScoped);
      yield* adapter.startSession({ threadId, runtimeMode: "full-access" });
      const sent = yield* adapter.sendTurn({ threadId, input: "Ask me first", attachments: [] });
      const bridge = makeTranslator({ driver: "claudeAgent", threadId });
      const core = makeToCore();
      const step = (input: BridgeInput) =>
        bridge.step(input).flatMap((signal) => core.step(signal, 0).signals);
      const turn = "r1" as TurnHandle;
      step({ kind: "start", session: SessionId.make("s1"), from: "fresh" });
      step({ kind: "started" });
      step({ kind: "send", turn, mode: "new" });
      step({ kind: "sent", turn, nativeTurn: sent.turnId });

      for (const first of ["abort", "answer"]) {
        const controller = new AbortController();
        const reply = ask!(
          "AskUserQuestion",
          {
            questions: [
              {
                question: "Which branch?",
                header: "Branch",
                multiSelect: false,
                options: [
                  { label: "main", description: "Use the default branch" },
                  { label: "next", description: "Use the preview branch" },
                ],
              },
            ],
          },
          { signal: controller.signal, toolUseID: first, requestId: first },
        );
        if (first === "abort") controller.abort();
        const opened = yield* Queue.take(questions);
        step({ kind: "event", event: opened });
        if (first === "abort") {
          yield* settle;
          // Any word of the CLI's says it lives, so it gave the question up itself.
          feed.push(lifecycle("other", "queued"));
        }
        if (first === "answer") {
          yield* adapter.respondToUserInput(threadId, ApprovalRequestId.make(opened.requestId!), {
            "Which branch?": "main",
          });
          controller.abort();
        }
        expect(yield* Effect.promise(() => reply)).toMatchObject(
          first === "abort"
            ? { behavior: "deny" }
            : { behavior: "allow", updatedInput: { answers: { "Which branch?": "main" } } },
        );
        expect(step({ kind: "event", event: yield* Queue.take(questions) })).toMatchObject([
          { kind: "request-closed", state: first === "abort" ? "dismissed" : "answered" },
        ]);
      }
    }).pipe(Effect.scoped, Effect.provide(adapterLayer)),
);

// witness: apps/server/src/provider/Layers/ClaudeAdapter.ts | (steeringTurnState === null && context.planning ? "default" : undefined) → undefined
it.live(
  "PU-CLAUDEPLAN: A plan Claude proposes from a plan mode it entered by itself is read in the record once, Claude is told that the person reads it, a subagent's plan goes to the agent that started it and not to the person, and the person's next message runs outside plan mode while one into the running turn leaves the mode alone; breaks: 'do it' is answered with another plan, because Claude may still only plan",
  () =>
    Effect.gen(function* () {
      const feed = sdkFeed();
      const query = fakeQuery(feed, []);
      const modes: string[] = [];
      let ask: CanUseTool | undefined;
      const adapter = yield* makeClaudeAdapter(yield* decodeClaudeSettings({}), {
        environment: { CLAUDE_CONFIG_DIR: "/nowhere/claude" },
        createQuery: (input) => {
          ask = input.options.canUseTool;
          return Object.assign(query(input), {
            setPermissionMode: async (mode: string) => {
              modes.push(mode);
            },
          });
        },
      });
      const threadId = ThreadId.make("plan");
      const { events, tell } = yield* listening(adapter, feed);
      yield* adapter.startSession({ threadId, runtimeMode: "full-access" });
      const first = yield* adapter.sendTurn({ threadId, input: "Plan it first", attachments: [] });
      yield* tell({
        type: "system",
        subtype: "status",
        status: null,
        permissionMode: "plan",
        uuid: "st1",
        session_id: "native-1",
      } as unknown as SDKMessage);
      yield* adapter.sendTurn({ threadId, input: "Keep it short", attachments: [] });
      expect(modes).toEqual([]);

      const plan = "# Plan: dark mode\n\n1. Add the switch.";
      const exitPlan = (toolUseID: string, text: string, agentID?: string) =>
        Effect.promise(async () =>
          ask!(
            "ExitPlanMode",
            { plan: text },
            {
              signal: new AbortController().signal,
              toolUseID,
              requestId: toolUseID,
              ...(agentID === undefined ? {} : { agentID }),
            },
          ),
        );
      expect(yield* exitPlan("tu0", "# A helper's plan", "helper")).toMatchObject({
        behavior: "deny",
        message: expect.stringContaining("the agent that started you"),
      });
      yield* tell({
        type: "assistant",
        uuid: "a1",
        session_id: "native-1",
        parent_tool_use_id: null,
        message: {
          id: "m1",
          role: "assistant",
          model: "claude",
          content: [{ type: "tool_use", id: "tu1", name: "ExitPlanMode", input: { plan } }],
        },
      } as unknown as SDKMessage);
      expect(yield* exitPlan("tu1", plan)).toEqual({ behavior: "deny", message: PLAN_IS_SEEN });
      expect(yield* exitPlan("tu2", " ")).toEqual({ behavior: "deny", message: PLAN_IS_EMPTY });
      yield* tell(turnResult);

      const turn = "r1" as TurnHandle;
      const bridge = makeTranslator({ driver: "claudeAgent", threadId });
      const core = makeToCore();
      const inputs: BridgeInput[] = [
        { kind: "start", session: SessionId.make("s1"), from: "fresh" },
        { kind: "started" },
        { kind: "send", turn, mode: "new" },
        { kind: "sent", turn, nativeTurn: first.turnId },
        ...events.map((event) => ({ kind: "event", event }) as const),
      ];
      const plans = inputs
        .flatMap((input) => bridge.step(input))
        .flatMap((signal) => core.step(signal, 0).signals)
        .flatMap((each) =>
          each.kind === "item-closed" && each.body.kind === "note" && each.body.answer
            ? [each.body.text]
            : [],
        );
      expect(plans).toEqual([plan]);

      yield* adapter.sendTurn({ threadId, input: "Do it", attachments: [] });
      expect(modes).toHaveLength(1);
      expect(modes).not.toContain("plan");
    }).pipe(Effect.scoped, Effect.provide(adapterLayer)),
);

// witness: apps/server/src/provider/claude/ClaudePermissions.ts | pendingInput.aborted = true; → runFork(cancel);
it.live(
  "PU-CLAUDECRASH: A question Claude's death gave up is not told as cancelled before the turn ends, so the engine asks it again; breaks: the question a crash cut off reads as dismissed and is lost",
  () =>
    Effect.gen(function* () {
      const feed = sdkFeed();
      const query = fakeQuery(feed, []);
      let ask: CanUseTool | undefined;
      const adapter = yield* makeClaudeAdapter(yield* decodeClaudeSettings({}), {
        environment: { CLAUDE_CONFIG_DIR: "/nowhere/claude" },
        createQuery: (input) => {
          ask = input.options.canUseTool;
          return query(input);
        },
      });
      const threadId = ThreadId.make("question-crash");
      const told: string[] = [];
      const exited = yield* Queue.unbounded<void>();
      const opened = yield* Queue.unbounded<void>();
      yield* Stream.runForEach(adapter.streamEvents, (event) => {
        told.push(event.type);
        if (event.type === "user-input.requested") return Queue.offer(opened, undefined);
        return event.type === "session.exited" ? Queue.offer(exited, undefined) : Effect.void;
      }).pipe(Effect.forkScoped);
      yield* adapter.startSession({ threadId, runtimeMode: "full-access" });
      yield* adapter.sendTurn({ threadId, input: "Ask me first", attachments: [] });
      const controller = new AbortController();
      const reply = ask!(
        "AskUserQuestion",
        { questions: [{ question: "Which branch?", header: "Branch", options: [] }] },
        { signal: controller.signal, toolUseID: "tu1", requestId: "q1" },
      );
      yield* Queue.take(opened);
      yield* settle;
      // The SDK's cleanup gives every open call up, then the stream breaks off.
      controller.abort();
      yield* settle;
      feed.fail(new Error("Claude Code process exited with code 137"));
      yield* Queue.take(exited);
      const order = told.filter((type) =>
        ["user-input.requested", "user-input.resolved", "turn.completed"].includes(type),
      );
      expect(order).toEqual(["user-input.requested", "turn.completed", "user-input.resolved"]);
      expect(yield* Effect.promise(() => reply)).toMatchObject({ behavior: "deny" });
    }).pipe(Effect.scoped, Effect.provide(adapterLayer)),
);

// witness: apps/server/src/provider/claude/ClaudeSessionStream.ts | if (lifecycle.state !== "started" && lifecycle.state !== "refused") return; → if (lifecycle.state !== "queued") return;
it.live(
  "PU-STEER-TAKEN: A message sent into Claude's running turn goes with a uuid of its own, and the CLI's word that the command on that uuid started is told once as the model taking that message, through the bridge as the send taken; one it refused is told as refused; a queued or other command's word tells nothing; breaks: a message waiting behind a 40 s step reads as read the moment it was sent, or never reads as read",
  () =>
    Effect.gen(function* () {
      const feed = sdkFeed();
      const prompts: SDKUserMessage[] = [];
      const claudeSettings = yield* decodeClaudeSettings({});
      const adapter = yield* makeClaudeAdapter(claudeSettings, {
        // No settings of whoever runs the case.
        environment: { CLAUDE_CONFIG_DIR: "/nowhere/claude" },
        createQuery: fakeQuery(feed, prompts),
      });
      const threadId = ThreadId.make("steer-taken");
      const { events, tell } = yield* listening(adapter, feed);
      yield* adapter.startSession({ threadId, runtimeMode: "full-access" });
      const first = yield* adapter.sendTurn({
        threadId,
        input: "Survey the workspace",
        attachments: [],
      });
      yield* settle;
      const steered = yield* adapter.sendTurn({
        threadId,
        input: "How long will it take?",
        attachments: [],
        messageId: "item-7",
      });
      yield* settle;
      expect(steered.turnId).toBe(first.turnId);
      const uuid = prompts.at(-1)?.uuid;
      expect(typeof uuid).toBe("string");
      expect(uuid).not.toBe(first.turnId);
      yield* tell(lifecycle(uuid!, "queued"), lifecycle("someone-else", "started"));
      expect(events.filter((event) => event.type === "message.taken")).toEqual([]);
      yield* tell(lifecycle(uuid!, "started"), lifecycle(uuid!, "started"));
      const taken = events.filter((event) => event.type === "message.taken");
      expect(taken.map((event) => event.payload)).toEqual([{ messageId: "item-7" }]);
      yield* adapter.sendTurn({ threadId, input: "And?", attachments: [], messageId: "item-8" });
      yield* settle;
      yield* tell(lifecycle(prompts.at(-1)!.uuid!, "refused"));
      const refused = events.filter((event) => event.type === "message.refused");
      expect(refused.map((event) => event.payload)).toEqual([{ messageId: "item-8" }]);

      const bridge = makeTranslator({ driver: "claudeAgent", threadId });
      const message = "item-7" as TurnHandle;
      const told = [
        { kind: "start", session: SessionId.make("s1"), from: "fresh" },
        { kind: "started" },
        { kind: "send", turn: "item-1" as TurnHandle, mode: "start" },
        { kind: "sent", turn: "item-1" as TurnHandle, nativeTurn: String(first.turnId) },
        { kind: "send", turn: message, mode: "steer" },
        { kind: "sent", turn: message, nativeTurn: String(steered.turnId) },
        { kind: "send", turn: "item-8" as TurnHandle, mode: "steer" },
        { kind: "sent", turn: "item-8" as TurnHandle, nativeTurn: String(steered.turnId) },
        ...[...taken, ...refused].map((event) => ({ kind: "event" as const, event })),
      ].flatMap((input) => bridge.step(input as BridgeInput));
      const takenSignals = told.filter((signal) => signal.type === "send.taken");
      expect(takenSignals).toHaveLength(1);
      expect(takenSignals[0]).toMatchObject({ type: "send.taken", turn: message });
      expect(told.at(-1)).toMatchObject({ type: "send.dropped", turn: "item-8" });
    }).pipe(Effect.scoped, Effect.provide(adapterLayer)),
);

/** A Claude session whose turn deploys, its query recording each call asked to move to the background. */
const deployingWith = (configDir: string) =>
  Effect.gen(function* () {
    const feed = sdkFeed();
    const prompts: SDKUserMessage[] = [];
    const moved: string[] = [];
    const claudeSettings = yield* decodeClaudeSettings({});
    const adapter = yield* makeClaudeAdapter(claudeSettings, {
      // No settings of whoever runs the case.
      environment: { CLAUDE_CONFIG_DIR: configDir },
      createQuery: fakeQuery(feed, prompts, moved),
    });
    const threadId = ThreadId.make("steer-moves");
    yield* adapter.startSession({ threadId, runtimeMode: "full-access" });
    yield* adapter.sendTurn({ threadId, input: "Deploy the app", attachments: [] });
    return { adapter, feed, prompts, moved, threadId };
  });
const deploying = deployingWith("/nowhere/claude");

const replySession = Effect.gen(function* () {
  const feed = sdkFeed();
  const adapter = yield* makeClaudeAdapter(yield* decodeClaudeSettings({}), {
    environment: { CLAUDE_CONFIG_DIR: "/nowhere/claude" },
    createQuery: fakeQuery(feed, []),
  });
  const threadId = ThreadId.make("placeholder");
  const { events, tell } = yield* listening(adapter, feed);
  yield* adapter.startSession({ threadId, runtimeMode: "full-access" });
  return { adapter, threadId, feed, events, tell };
});

const placeholder = "No response requested.";
const snapshot = (id: string, ...texts: string[]) =>
  ({
    type: "assistant",
    uuid: id,
    session_id: "native-1",
    parent_tool_use_id: null,
    message: {
      id,
      role: "assistant",
      content: texts.map((text) => ({ type: "text", text })),
    },
  }) as unknown as SDKMessage;

const textDelta = (text: string) =>
  ({
    type: "stream_event",
    session_id: "native-1",
    parent_tool_use_id: null,
    event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
  }) as unknown as SDKMessage;

const replies = (events: ReadonlyArray<ProviderRuntimeEvent>) =>
  events.flatMap((event) =>
    event.type === "content.delta" && event.payload.streamKind === "assistant_text"
      ? [event.payload.delta]
      : [],
  );

const missingReplies = (events: ReadonlyArray<ProviderRuntimeEvent>) =>
  events.filter(
    (event) => event.type === "turn.completed" && event.payload.stopReason === "no_reply",
  );

// witness: apps/server/src/provider/claude/ClaudeAssistantText.ts | blocks.every(isPlaceholderBlock) → blocks.some(isPlaceholderBlock)
it.live(
  "PU-PLACEHOLDER-REPLY: Only a completed prompt with nothing but placeholder text reports a missing reply",
  () =>
    Effect.gen(function* () {
      const { adapter, threadId, feed, events, tell } = yield* replySession;
      for (const [id, texts, missing] of [
        ["snapshot", [placeholder], 1],
        ["stream", [placeholder], 1],
        ["wake", [placeholder], 0],
        ["mixed", [placeholder, "Ready."], 0],
        ["multiple", ["(no content)", placeholder], 1],
        ["empty", [], 0],
      ] as const) {
        if (id !== "wake") {
          yield* adapter.sendTurn({ threadId, input: "Is it ready?", attachments: [] });
        }
        const start = events.length;
        if (id === "stream") {
          feed.push(textDelta("No response "));
          feed.push(textDelta("requested."));
        }
        yield* tell(snapshot(id, ...texts));
        const expected = id === "mixed" ? ["Ready."] : [];
        expect(replies(events.slice(start)), id).toEqual(expected);
        yield* tell({ ...turnResult, result: texts.at(-1) ?? "" } as SDKMessage);
        expect(replies(events.slice(start)), id).toEqual(expected);
        expect(missingReplies(events.slice(start)), id).toHaveLength(missing);
      }
    }).pipe(Effect.scoped, Effect.provide(adapterLayer)),
);

// witness: apps/server/src/provider/claude/ClaudeAssistantText.ts | block.responseId === undefined || block.responseId === responseId → turnState.responseId === undefined || block.responseId === responseId
it.live(
  "PU-REPLY-SNAPSHOT: A later response can answer after a placeholder without streaming either message",
  () =>
    Effect.gen(function* () {
      const { adapter, threadId, events, tell } = yield* replySession;
      yield* adapter.sendTurn({ threadId, input: "Is it ready?", attachments: [] });
      yield* tell(snapshot("first", placeholder), snapshot("second", "Deployed."));
      expect(replies(events)).toEqual(["Deployed."]);
      yield* tell(turnResult);
      expect(replies(events)).toEqual(["Deployed."]);
      expect(missingReplies(events)).toHaveLength(0);
    }).pipe(Effect.scoped, Effect.provide(adapterLayer)),
);

// witness: apps/server/src/provider/claude/ClaudeSdkMessages.ts | isClaudePlaceholder(start) || CLAUDE_PLACEHOLDERS.some → CLAUDE_PLACEHOLDERS.some
it.live(
  "PU-PLACEHOLDER-SPACE: A newline keeps a streamed placeholder hidden until more words follow",
  () =>
    Effect.gen(function* () {
      const { adapter, threadId, events, tell } = yield* replySession;
      for (const suffix of ["", "Actually, it finished."]) {
        const start = events.length;
        yield* adapter.sendTurn({ threadId, input: "Is it ready?", attachments: [] });
        yield* tell(textDelta(placeholder), textDelta("\n"));
        expect(replies(events.slice(start))).toEqual([]);
        const text = placeholder + "\n" + suffix;
        if (suffix) {
          yield* tell(textDelta(suffix));
          expect(replies(events.slice(start))).toEqual([text]);
        }
        yield* tell(snapshot(`reply-${start}`, text), {
          ...turnResult,
          result: text,
        } as SDKMessage);
        expect(replies(events.slice(start))).toEqual(suffix ? [text] : []);
        expect(missingReplies(events.slice(start))).toHaveLength(suffix ? 0 : 1);
      }
    }).pipe(Effect.scoped, Effect.provide(adapterLayer)),
);

// witness: apps/server/src/provider/claude/ClaudeToolCalls.ts | if (context.stopped || turnId === undefined || !unread) return; → if (context.stopped || turnId === undefined) return;
it.live(
  "PU-STEER-MOVES: While a message sent into Claude's running turn waits unread, the Mate's own shell its call waits on in the foreground is asked to move to the background, whether it runs as the message is sent or starts while it waits; one already in the background, or one that starts once the message was taken, is never asked; breaks: a message sent during a 40 s deploy sits unread until the command ends, or a long command is cut loose from its call though nobody wrote",
  () =>
    Effect.gen(function* () {
      const { adapter, feed, prompts, moved, threadId } = yield* deploying;
      feed.push(taskStarted("deploy", "toolu-deploy", false));
      feed.push(taskStarted("watch", "toolu-watch", true));
      yield* settle;
      expect(moved).toEqual([]);

      yield* adapter.sendTurn({
        threadId,
        input: "Also bump the version",
        attachments: [],
        messageId: "item-9",
      });
      yield* settle;
      expect(moved).toEqual(["toolu-deploy"]);

      feed.push({
        type: "system",
        subtype: "task_updated",
        task_id: "deploy",
        patch: { is_backgrounded: true },
        uuid: "deploy-moved",
        session_id: "native-1",
      } as unknown as SDKMessage);
      feed.push(taskStarted("build", "toolu-build", false));
      yield* settle;
      expect(moved).toEqual(["toolu-deploy", "toolu-build"]);

      feed.push(lifecycle(prompts.at(-1)!.uuid!, "started"));
      feed.push(taskStarted("tests", "toolu-tests", false));
      yield* settle;
      expect(moved).toEqual(["toolu-deploy", "toolu-build"]);
    }).pipe(Effect.scoped, Effect.provide(adapterLayer)),
);

/** The Mate's response, its calls one batch: Claude Code runs them one after another. */
const batch = (id: string, calls: ReadonlyArray<readonly [string, string]>) =>
  ({
    type: "assistant",
    uuid: `${id}-message`,
    session_id: "native-1",
    parent_tool_use_id: null,
    message: {
      id,
      role: "assistant",
      model: "claude-opus-5-5",
      content: calls.map(([toolUseId, command]) => ({
        type: "tool_use",
        id: toolUseId,
        name: "Bash",
        input: { command },
      })),
    },
  }) as unknown as SDKMessage;
/** The Mate's model response starts streaming. */
const responseStart = (id: string) =>
  ({
    type: "stream_event",
    uuid: `${id}-start`,
    session_id: "native-1",
    parent_tool_use_id: null,
    event: { type: "message_start", message: { id, role: "assistant", content: [] } },
  }) as unknown as SDKMessage;
/** A call of that response starts streaming at its block index. */
const callStart = (index: number, toolUseId: string) =>
  ({
    type: "stream_event",
    uuid: `${toolUseId}-start`,
    session_id: "native-1",
    parent_tool_use_id: null,
    event: {
      type: "content_block_start",
      index,
      content_block: { type: "tool_use", id: toolUseId, name: "Bash", input: {} },
    },
  }) as unknown as SDKMessage;
/** A call of the Mate's returned. */
const returned = (toolUseId: string) =>
  ({
    type: "user",
    uuid: `${toolUseId}-result`,
    session_id: "native-1",
    parent_tool_use_id: null,
    message: {
      role: "user",
      content: [{ type: "tool_result", tool_use_id: toolUseId, content: "ok" }],
    },
  }) as unknown as SDKMessage;

// witness: apps/server/src/provider/claude/ClaudeToolCalls.ts | if (responseId !== undefined && tool.responseId === responseId && !running.has(tool.itemId)) { → if (responseId !== undefined && tool.responseId === responseId) {
it.live(
  'PU-STEER-BATCH: While a message sent into Claude\'s running turn waits unread, a call whose response still has a later call to start stays in the foreground and the next is moved once it runs, while calls of one response that already run side by side all move and a call left by a cut-off response holds none back; breaks: a message sent during "build, then test" moves the build to the background and the test runs before the build ended',
  () =>
    Effect.gen(function* () {
      const { adapter, feed, moved, threadId } = yield* deploying;
      feed.push(
        batch("response-1", [
          ["toolu-build", "vp run build"],
          ["toolu-test", "vp test run"],
        ]),
      );
      feed.push(taskStarted("build", "toolu-build", false));
      yield* settle;
      yield* adapter.sendTurn({
        threadId,
        input: "Also bump the version",
        attachments: [],
        messageId: "item-9",
      });
      yield* settle;
      expect(moved).toEqual([]);

      feed.push({
        type: "system",
        subtype: "task_updated",
        task_id: "build",
        patch: { status: "completed" },
        uuid: "build-ended",
        session_id: "native-1",
      } as unknown as SDKMessage);
      feed.push(returned("toolu-build"));
      feed.push(taskStarted("test", "toolu-test", false));
      yield* settle;
      expect(moved).toEqual(["toolu-test"]);

      const side = yield* deploying;
      for (const message of [
        batch("response-1", [
          ["toolu-a", "vp run lint"],
          ["toolu-b", "vp run typecheck"],
        ]),
        taskStarted("a", "toolu-a", false),
        taskStarted("b", "toolu-b", false),
      ])
        side.feed.push(message);
      yield* settle;
      yield* side.adapter.sendTurn({
        threadId: side.threadId,
        input: "Also bump the version",
        attachments: [],
        messageId: "item-9",
      });
      yield* settle;
      expect(side.moved.toSorted()).toEqual(["toolu-a", "toolu-b"]);

      const retried = yield* deploying;
      for (const message of [
        responseStart("response-cut"),
        callStart(0, "toolu-cut-0"),
        callStart(1, "toolu-cut-1"),
        responseStart("response-2"),
        callStart(0, "toolu-deploy"),
        taskStarted("deploy", "toolu-deploy", false),
      ])
        retried.feed.push(message);
      yield* settle;
      yield* retried.adapter.sendTurn({
        threadId: retried.threadId,
        input: "Also bump the version",
        attachments: [],
        messageId: "item-9",
      });
      yield* settle;
      expect(retried.moved).toEqual(["toolu-deploy"]);
    }).pipe(Effect.scoped, Effect.provide(adapterLayer)),
);

// witness: apps/server/src/provider/claude/ClaudeUserMessage.ts | return name !== undefined && skills.has(name); → return name !== undefined;
it.live(
  "PU-STEER-COMMAND: A skill's command sent into Claude's running turn (`/review …`) moves no call to the background, since the running turn may never read it, while a message that opens with a path or a comment (`/tmp is full`, `// why`) still does; breaks: a skill named while Claude works cuts every long command of the turn loose for a message read only after the turn ends, or \"/var/www returns a 500\" waits out a whole deploy",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const configDir = yield* fs.makeTempDirectoryScoped({ prefix: "claude-steer-skills-" });
      yield* fs.makeDirectory(`${configDir}/skills/review`, { recursive: true });
      yield* fs.writeFileString(
        `${configDir}/skills/review/SKILL.md`,
        "---\ndescription: Review a change\n---\n",
      );
      const { adapter, feed, moved, threadId } = yield* deployingWith(configDir);
      feed.push(taskStarted("deploy", "toolu-deploy", false));
      yield* settle;
      yield* adapter.sendTurn({
        threadId,
        input: "/review the deploy script",
        attachments: [],
        messageId: "item-8",
      });
      feed.push(taskStarted("build", "toolu-build", false));
      yield* settle;
      expect(moved).toEqual([]);

      yield* adapter.sendTurn({
        threadId,
        input: "/tmp is full",
        attachments: [],
        messageId: "item-9",
      });
      yield* settle;
      expect(moved).toEqual(["toolu-deploy", "toolu-build"]);
    }).pipe(Effect.scoped, Effect.provide(adapterLayer)),
);

// witness: apps/server/src/provider/claude/ClaudeSessionStream.ts | if (lifecycle.state !== "queued") context.steersSent.delete(uuid); → if (lifecycle.state === "started") context.steersSent.delete(uuid);
it.live(
  "PU-STEER-DROPPED: A message sent into Claude's running turn that Claude Code discards or refuses waits no longer: a shell that starts after it stays in the foreground; breaks: after one discarded message every long command of the session moves to the background three seconds in, though nobody wrote",
  () =>
    Effect.gen(function* () {
      const { adapter, feed, prompts, moved, threadId } = yield* deploying;
      const { tell } = yield* listening(adapter, feed);
      for (const [index, state] of ["discarded", "refused"].entries()) {
        yield* adapter.sendTurn({
          threadId,
          input: "Also bump the version",
          attachments: [],
          messageId: `item-${index}`,
        });
        yield* settle;
        feed.push(lifecycle(prompts.at(-1)!.uuid!, "queued"));
        feed.push(lifecycle(prompts.at(-1)!.uuid!, state));
      }
      yield* tell(taskStarted("deploy", "toolu-deploy", false));
      expect(moved).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(adapterLayer)),
);

// witness: apps/server/src/provider/claude/ClaudeToolCalls.ts | (steer) => steer.turnId === turnId && !steer.command, → (steer) => !steer.command,
it.live(
  "PU-STEER-OLDTURN: A message left unread when its turn ended never moves a shell of a later turn to the background; breaks: a message Claude never took sends the next turn's long commands to the background though nobody wrote during that turn",
  () =>
    Effect.gen(function* () {
      const { adapter, feed, moved, threadId } = yield* deploying;
      yield* adapter.sendTurn({
        threadId,
        input: "Also bump the version",
        attachments: [],
        messageId: "item-9",
      });
      feed.push(turnResult);
      yield* settle;
      yield* adapter.sendTurn({ threadId, input: "Run the test suite", attachments: [] });
      feed.push(taskStarted("suite", "toolu-suite", false));
      yield* settle;
      expect(moved).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(adapterLayer)),
);

// witness: apps/server/src/provider/claude/ClaudeSessionStream.ts | yield* lifecycle.state === "queued" ? context.unread.held(uuid) : context.unread.gone(uuid); → if (lifecycle.state !== "queued") yield* context.unread.gone(uuid);
it.live(
  "PU-STEER-UNREAD: A message sent into Claude's running turn stands in the thread's unread file from the CLI's word that it is queued until its word that the model took it, or until the turn's end, and what an earlier server left there goes as the session starts; breaks: a person's message waits up to 15 minutes behind a build the Mate only watches",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { stateDir } = yield* ServerConfig;
      const threadId = ThreadId.make("steer-unread");
      const target = unreadFileOf(stateDir, threadId);
      const unread = fs.readFileString(target).pipe(Effect.orElseSucceed(() => null));
      yield* fs.makeDirectory(`${stateDir}/mate-serving`, { recursive: true });
      yield* fs.writeFileString(target, "an-earlier-servers");

      const feed = sdkFeed();
      const prompts: SDKUserMessage[] = [];
      const adapter = yield* makeClaudeAdapter(yield* decodeClaudeSettings({}), {
        // No settings of whoever runs the case.
        environment: { CLAUDE_CONFIG_DIR: "/nowhere/claude" },
        createQuery: fakeQuery(feed, prompts),
      });
      const { tell } = yield* listening(adapter, feed);
      yield* adapter.startSession({ threadId, runtimeMode: "full-access" });
      expect(yield* unread).toBe("");

      yield* adapter.sendTurn({ threadId, input: "Deploy the app", attachments: [] });
      const steer = Effect.fn(function* (messageId: string) {
        yield* adapter.sendTurn({ threadId, input: "And now?", attachments: [], messageId });
        yield* settle;
        return prompts.at(-1)!.uuid!;
      });

      const first = yield* steer("item-1");
      yield* tell();
      expect(yield* unread).toBe("");
      yield* tell(lifecycle(first, "queued"));
      expect(yield* unread).toBe("item-1");
      yield* tell(lifecycle(first, "started"));
      expect(yield* unread).toBe("");

      yield* tell(lifecycle(yield* steer("item-2"), "queued"));
      expect(yield* unread).toBe("item-2");
      yield* tell(turnResult);
      expect(yield* unread).toBe("");
    }).pipe(Effect.scoped, Effect.provide(adapterLayer)),
);
