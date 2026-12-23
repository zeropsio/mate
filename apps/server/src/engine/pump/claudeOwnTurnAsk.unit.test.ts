import * as NodeOS from "node:os";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import type { Options as ClaudeQueryOptions, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { expect, it } from "@effect/vitest";
import {
  ClaudeSettings,
  SessionId,
  ThreadId,
  type ProviderRuntimeEvent,
  type TurnHandle,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { ServerConfig } from "../../config.ts";
import { makeClaudeAdapter } from "../../provider/Layers/ClaudeAdapter.ts";
import { ServerSettingsService } from "../../serverSettings.ts";
import { ClaudeThreadExtensionRegistry } from "../../spi/claudeThreadProfile.ts";
import { ThreadToolPolicyRegistry } from "../../spi/threadToolPolicy.ts";
import { makeTranslator, type BridgeInput } from "../bridge/translate.ts";

/** The SDK's messages, handed to the adapter one at a time as the case pushes them. */
const sdkFeed = () => {
  const queued: SDKMessage[] = [];
  let wake: (() => void) | undefined;
  return {
    push: (message: SDKMessage) => {
      queued.push(message);
      wake?.();
    },
    iterator: (): AsyncIterator<SDKMessage> => ({
      next: async () => {
        while (queued.length === 0) await new Promise<void>((resolve) => (wake = resolve));
        return { done: false, value: queued.shift()! };
      },
    }),
  };
};
const decodeClaudeSettings = Schema.decodeEffect(ClaudeSettings);
/** Lets the adapter's fibers take what was pushed. */
const settle = Effect.repeat(Effect.yieldNow, { times: 40 });

// witness: apps/server/src/provider/Layers/ClaudeAdapter.ts | if (steeringTurnState?.synthetic === true) steeringTurnState.messageTaken = true; → void steeringTurnState;
it.live(
  "PU-OWNASK: A message sent while Claude's own turn waits on the person's approval goes into that turn, the approval stays open until it is answered, a message sent after the answer goes into the same turn, and the turn ends once; breaks: Claude asks to approve `git push` in its own turn, the person answers and sends a second message, the send closes the still running turn as stale, and the first message's run ends while Claude still works on it",
  () =>
    Effect.gen(function* () {
      const feed = sdkFeed();
      let options: ClaudeQueryOptions | undefined;
      const claudeSettings = yield* decodeClaudeSettings({});
      const adapter = yield* makeClaudeAdapter(claudeSettings, {
        // No settings of whoever runs the case.
        environment: { CLAUDE_CONFIG_DIR: "/nowhere/claude" },
        createQuery: (input) => {
          options = input.options;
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
            backgroundTasks: async () => false,
            stopTask: async () => {},
            applyFlagSettings: async () => {},
            getContextUsage: async () => {
              throw new Error("not read here");
            },
            close: () => {},
            [Symbol.asyncIterator]: feed.iterator,
          };
        },
      });
      const threadId = ThreadId.make("own-ask");
      const events: ProviderRuntimeEvent[] = [];
      yield* Stream.runForEach(adapter.streamEvents, (event) =>
        Effect.sync(() => events.push(event)),
      ).pipe(Effect.forkScoped);
      yield* adapter.startSession({ threadId, runtimeMode: "approval-required" });
      // Claude opens a turn of its own on a finished job and asks to push.
      feed.push({
        type: "assistant",
        uuid: "a1",
        session_id: "native-1",
        parent_tool_use_id: null,
        message: {
          id: "m1",
          role: "assistant",
          model: "claude",
          content: [{ type: "text", text: "Checks passed; pushing." }],
        },
      } as unknown as SDKMessage);
      yield* settle;
      const approval = options!.canUseTool!(
        "Bash",
        { command: "git push" },
        { signal: new AbortController().signal, toolUseID: "tu1", requestId: "q1" },
      );
      yield* settle;
      const own = events.find((event) => event.type === "turn.started");
      const sent = yield* adapter.sendTurn({ threadId, input: "ship it", attachments: [] });
      yield* settle;
      expect(sent.turnId).toBe(own?.turnId);
      expect(events.filter((event) => event.type === "turn.completed")).toEqual([]);

      // The same events through the bridge, with the engine's send of the message.
      const bridge = makeTranslator({ driver: "claudeAgent", threadId });
      const message = "r2" as TurnHandle;
      const fed = events.length;
      const inputs: BridgeInput[] = [
        { kind: "start", session: SessionId.make("s1"), from: "fresh" },
        { kind: "started" },
        ...events.map((event) => ({ kind: "event" as const, event })),
        { kind: "send", turn: message, mode: "steer" },
        { kind: "sent", turn: message, nativeTurn: String(sent.turnId) },
      ];
      const told = inputs.flatMap((input) => bridge.step(input));
      const opened = told.find((signal) => signal.type === "turn.opened");
      expect(opened).toMatchObject({ origin: "self" });
      expect(told.find((signal) => signal.type === "send.accepted")).toMatchObject({
        turn: message,
        as: "steered",
        into: opened?.type === "turn.opened" ? opened.turn : undefined,
      });
      expect(told.filter((signal) => signal.type === "request.closed")).toEqual([]);

      const request = events.find((event) => event.type === "request.opened");
      yield* adapter.respondToRequest(threadId, request!.requestId as never, "accept");
      expect(yield* Effect.promise(() => approval)).toMatchObject({ behavior: "allow" });

      // Claude pushes in the same turn; the person sends a second message meanwhile.
      const again = yield* adapter.sendTurn({ threadId, input: "and tag it", attachments: [] });
      yield* settle;
      expect(again.turnId).toBe(own?.turnId);
      expect(events.filter((event) => event.type === "turn.completed")).toEqual([]);
      feed.push({
        type: "result",
        subtype: "success",
        uuid: "res1",
        session_id: "native-1",
        is_error: false,
        num_turns: 3,
        result: "Pushed and tagged.",
        duration_ms: 1,
        duration_api_ms: 1,
        total_cost_usd: 0,
        usage: { input_tokens: 1, output_tokens: 1 },
        modelUsage: {},
        permission_denials: [],
        origin: { kind: "task-notification" },
      } as unknown as SDKMessage);
      yield* settle;
      expect(
        events.filter((event) => event.type === "turn.completed").map((event) => event.turnId),
      ).toEqual([own?.turnId]);

      const second = "r3" as TurnHandle;
      const after = [
        { kind: "send", turn: second, mode: "steer" },
        { kind: "sent", turn: second, nativeTurn: String(again.turnId) },
        ...events.slice(fed).map((event) => ({ kind: "event" as const, event })),
      ] satisfies BridgeInput[];
      const toldAfter = after.flatMap((input) => bridge.step(input));
      expect(toldAfter.find((signal) => signal.type === "send.accepted")).toMatchObject({
        turn: second,
        as: "steered",
        into: opened?.type === "turn.opened" ? opened.turn : undefined,
      });
      expect([...told, ...toldAfter].filter((signal) => signal.type === "turn.ended")).toHaveLength(
        1,
      );
    }).pipe(
      Effect.scoped,
      Effect.provide(
        Layer.mergeAll(
          ServerConfig.layerTest(NodeOS.tmpdir(), NodeOS.tmpdir()),
          ServerSettingsService.layerTest(),
          ThreadToolPolicyRegistry.layer,
          ClaudeThreadExtensionRegistry.layer,
        ).pipe(Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
      ),
    ),
);
