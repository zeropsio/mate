import * as NodeOS from "node:os";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import type {
  Options as ClaudeQueryOptions,
  SDKMessage,
  SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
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

// witness: apps/server/src/provider/claude/ClaudeSessionStream.ts |       if (lifecycle.state !== "started") return; →       if (lifecycle.state !== "queued") return;
it.live(
  "PU-STEER-TAKEN: A message sent into Claude's running turn goes with a uuid of its own, and the CLI's word that the command on that uuid started is told once as the model taking that message, through the bridge as the send taken; a queued or other command's word tells nothing; breaks: a message waiting behind a 40 s step reads as read the moment it was sent, or never reads as read",
  () =>
    Effect.gen(function* () {
      const feed = sdkFeed();
      const prompts: SDKUserMessage[] = [];
      let options: ClaudeQueryOptions | undefined;
      const claudeSettings = yield* decodeClaudeSettings({});
      const adapter = yield* makeClaudeAdapter(claudeSettings, {
        environment: {},
        createQuery: (input) => {
          options = input.options;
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
            applyFlagSettings: async () => {},
            getContextUsage: async () => {
              throw new Error("not read here");
            },
            close: () => {},
            [Symbol.asyncIterator]: feed.iterator,
          };
        },
      });
      void options;
      const threadId = ThreadId.make("steer-taken");
      const events: ProviderRuntimeEvent[] = [];
      yield* Stream.runForEach(adapter.streamEvents, (event) =>
        Effect.sync(() => events.push(event)),
      ).pipe(Effect.forkScoped);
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
      const lifecycle = (command_uuid: string, state: string) =>
        ({
          type: "command_lifecycle",
          command_uuid,
          state,
          session_id: "native-1",
        }) as unknown as SDKMessage;
      feed.push(lifecycle(uuid!, "queued"));
      feed.push(lifecycle("someone-else", "started"));
      yield* settle;
      expect(events.filter((event) => event.type === "message.taken")).toEqual([]);
      feed.push(lifecycle(uuid!, "started"));
      feed.push(lifecycle(uuid!, "started"));
      yield* settle;
      const taken = events.filter((event) => event.type === "message.taken");
      expect(taken.map((event) => event.payload)).toEqual([{ messageId: "item-7" }]);

      const bridge = makeTranslator({ driver: "claudeAgent", threadId });
      const message = "item-7" as TurnHandle;
      const told = [
        { kind: "start", session: SessionId.make("s1"), from: "fresh" },
        { kind: "started" },
        { kind: "send", turn: "item-1" as TurnHandle, mode: "start" },
        { kind: "sent", turn: "item-1" as TurnHandle, nativeTurn: String(first.turnId) },
        { kind: "send", turn: message, mode: "steer" },
        { kind: "sent", turn: message, nativeTurn: String(steered.turnId) },
        ...taken.map((event) => ({ kind: "event" as const, event })),
      ].flatMap((input) => bridge.step(input as BridgeInput));
      const takenSignals = told.filter((signal) => signal.type === "send.taken");
      expect(takenSignals).toHaveLength(1);
      expect(takenSignals[0]).toMatchObject({ type: "send.taken", turn: message });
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
