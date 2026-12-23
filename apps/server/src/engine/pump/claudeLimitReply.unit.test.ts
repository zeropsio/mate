import * as NodeOS from "node:os";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { expect, it } from "@effect/vitest";
import { ClaudeSettings, ThreadId, type ProviderRuntimeEvent } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { ServerConfig } from "../../config.ts";
import { makeClaudeAdapter } from "../../provider/Layers/ClaudeAdapter.ts";
import { ServerSettingsService } from "../../serverSettings.ts";
import { ClaudeThreadExtensionRegistry } from "../../spi/claudeThreadProfile.ts";
import { ThreadToolPolicyRegistry } from "../../spi/threadToolPolicy.ts";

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
/** Lets the adapter's fibers take what was pushed. */
/** Claude Code's reply when the account's monthly spend limit refuses a turn, as a Mate recorded it (2026-12-18). */
const SPEND_LIMIT_WORDS =
  "You've hit your monthly spend limit. Switch to another model, or manage usage credits at https://claude.ai/settings/usage?from=cc_cli_limit_message, to continue.";

/** Claude Code's reply when the account's login ran out, as a Mate recorded it (2026-12-16). */
const SIGNED_OUT_WORDS =
  "Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login` to sign in again, or use `claude setup-token` and set CLAUDE_CODE_OAUTH_TOKEN for unattended jobs";

/** Claude Code's reply when the account's plan has ended, as a Mate recorded it (2026-12-23). */
const PLAN_ENDED_WORDS =
  "Claude Code can't use your Claude subscription, usually because your plan has ended or a payment is past due · Pay or renew at https://claude.ai/settings/billing (if you just paid, try again shortly)";

const REPLIES = [
  {
    error: "rate_limit",
    status: 429,
    words: SPEND_LIMIT_WORDS,
    ends: "usage_limit",
    says: "Claude usage limit reached.",
  },
  {
    error: "authentication_failed",
    status: 401,
    words: SIGNED_OUT_WORDS,
    ends: "provider_error",
    says: "Claude could not authenticate.",
  },
  {
    error: "oauth_org_not_allowed",
    status: 403,
    words: PLAN_ENDED_WORDS,
    ends: "provider_error",
    says: PLAN_ENDED_WORDS,
  },
] as const;

// witness: apps/server/src/provider/claude/ClaudeMessages.ts | !ACCOUNT_REFUSALS.has(message.error) → true
it.live(
  "PU-LIMITREPLY: A turn Claude refuses, over its spend limit, its login that ran out or its account that may not be used, ends as that failure in words that say why, and Claude Code's own reply never becomes the agent's words in the conversation; breaks: the CLI's \"You've hit your monthly spend limit\", or its \"Run claude auth login\", stands as the Mate's answer",
  () =>
    Effect.forEach(REPLIES, (reply) =>
      Effect.gen(function* () {
        const feed = sdkFeed();
        const claudeSettings = yield* decodeClaudeSettings({});
        const adapter = yield* makeClaudeAdapter(claudeSettings, {
          // No settings of whoever runs the case.
          environment: { CLAUDE_CONFIG_DIR: "/nowhere/claude" },
          createQuery: () => ({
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
          }),
        });
        const threadId = ThreadId.make("spend-limit");
        const events: ProviderRuntimeEvent[] = [];
        yield* Stream.runForEach(adapter.streamEvents, (event) =>
          Effect.sync(() => events.push(event)),
        ).pipe(Effect.forkScoped);
        yield* adapter.startSession({ threadId, runtimeMode: "full-access" });
        yield* adapter.sendTurn({ threadId, input: "redo the homepage", attachments: [] });
        yield* settle;
        const resetsAt = 1_900_000_000;
        const limitInfo = {
          status: "rejected",
          overageDisabledReason: "org_level_disabled_until",
          isUsingOverage: false,
          errorCode: "credits_required",
        };
        if (reply.error === "rate_limit")
          feed.push({
            type: "rate_limit_event",
            uuid: "rl1",
            session_id: "native-1",
            rate_limit_info: { ...limitInfo, resetsAt },
          } as unknown as SDKMessage);
        feed.push({
          type: "assistant",
          uuid: "a1",
          session_id: "native-1",
          parent_tool_use_id: null,
          error: reply.error,
          is_api_error_message: true,
          api_error_status: reply.status,
          message: {
            id: "m1",
            role: "assistant",
            model: "<synthetic>",
            content: [{ type: "text", text: reply.words }],
          },
        } as unknown as SDKMessage);
        feed.push({
          type: "result",
          subtype: "success",
          uuid: "res1",
          session_id: "native-1",
          is_error: false,
          num_turns: 1,
          result: "",
          stop_reason: "stop_sequence",
          terminal_reason: "api_error",
          duration_ms: 1,
          duration_api_ms: 1,
          total_cost_usd: 0,
          usage: { input_tokens: 1, output_tokens: 1 },
          modelUsage: {},
          permission_denials: [],
        } as unknown as SDKMessage);
        yield* settle;

        const said = events
          .filter((event) => event.type !== "runtime.error" && event.type !== "turn.completed")
          .filter((event) => JSON.stringify({ ...event, raw: undefined }).includes(reply.words))
          .map((event) => event.type);
        expect(said).toEqual([]);
        expect(
          events.filter((event) => event.type === "runtime.error").map((event) => event.payload),
        ).toEqual([
          expect.objectContaining({
            class: reply.ends,
            message: expect.stringContaining(reply.says),
          }),
        ]);
        expect(events.filter((event) => event.type === "turn.completed")).toHaveLength(1);
      }).pipe(Effect.scoped),
    ).pipe(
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
