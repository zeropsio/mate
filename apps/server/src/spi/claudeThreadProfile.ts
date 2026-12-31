/**
 * claudeThreadProfile — Claude's side of the thread tool policy SPI.
 *
 * The second of the two files the ported zone may import from `spi/`; like
 * `threadToolPolicy.ts` it imports nothing from `provider/**`. From a
 * thread's profile it makes the options the Claude adapter adds to its
 * session. Codex has a file of its own.
 *
 * @module claudeThreadProfile
 */
import type {
  Options as ClaudeQueryOptions,
  HookCallback,
  HookCallbackMatcher,
  HookEvent,
  McpSdkServerConfigWithInstance,
  SyncHookJSONOutput,
} from "@anthropic-ai/claude-agent-sdk";
import type { ModelSelection, ProviderInstanceId } from "@t3tools/contracts";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import {
  type InstallSlot,
  projectGuidanceFor,
  type ThreadSessionStart,
  type ThreadTool,
  threadProfileFor,
  threadToolsFor,
  type ThreadToolPolicy,
  ThreadToolPolicyRegistry,
  type ThreadToolProfile,
  type ToolDecision,
} from "./threadToolPolicy.ts";

/** The policies as the adapter's context has them: they may be absent. */
type ThreadPolicies = Option.Option<InstallSlot<ThreadToolPolicy>>;

/**
 * Read once, when the adapter is built. Optional on purpose, so neither the
 * Claude driver's nor the replay's requirements change: without the
 * registry every thread simply has no profile.
 */
export const readClaudeThreadPolicies: Effect.Effect<ThreadPolicies> =
  Effect.serviceOption(ThreadToolPolicyRegistry);

export interface ClaudeThreadSetup {
  readonly profile: ThreadToolProfile;
  /** The project's AGENTS.md with zcp's rules in it, for a thread below the project's root. */
  readonly guidance: string | undefined;
}

/** What a session starts with: nothing unless the thread has a profile. */
export const resolveClaudeThreadSetup = (
  policies: ThreadPolicies,
  thread: Parameters<ThreadToolPolicy["profileFor"]>[0],
): Effect.Effect<ClaudeThreadSetup | undefined> =>
  Effect.gen(function* () {
    const profile = yield* threadProfileFor(policies, thread);
    if (profile === undefined) return undefined;
    return { profile, guidance: yield* projectGuidanceFor(profile, { rules: true }) };
  });

/**
 * The model selection a profiled thread runs with: the profile's model and
 * effort over the thread's own choice, the thread's other options kept.
 * Effort needs a model, so an effort-only profile on a thread with no
 * selection changes nothing.
 */
export function claudeProfileModelSelection(
  profile: ThreadToolProfile | undefined,
  instanceId: ProviderInstanceId,
  selection: ModelSelection | undefined,
): ModelSelection | undefined {
  const model = profile?.model ?? selection?.model;
  if (!profile || !model || (profile.model === undefined && profile.effort === undefined)) {
    return selection;
  }
  const kept = (selection?.options ?? []).filter(
    (option) => profile.effort === undefined || option.id !== "effort",
  );
  const options =
    profile.effort === undefined ? kept : [...kept, { id: "effort", value: profile.effort }];
  return { instanceId, model, ...(options.length > 0 ? { options } : {}) };
}

/**
 * A turn's model selection: the profile is asked again at every turn, so a
 * changed model or effort applies from the thread's next turn on, in the
 * same conversation.
 */
export const claudeTurnModelSelection = (
  policies: ThreadPolicies,
  thread: Parameters<ThreadToolPolicy["profileFor"]>[0],
  selection: ModelSelection | undefined,
): Effect.Effect<ModelSelection | undefined> =>
  Effect.map(threadProfileFor(policies, thread), (profile) =>
    claudeProfileModelSelection(profile, thread.instanceId, selection),
  );

/** The adapter's bridge from an SDK callback into Effect (`Effect.runPromiseWith` of its context). */
export type RunPromise = <A, E>(effect: Effect.Effect<A, E>) => Promise<A>;

/** How long a tool call waits for the profile's decision before it is denied. */
export const DECIDE_TOOL_TIMEOUT = Duration.seconds(15);

const preToolUseOutput = (decision: ToolDecision): SyncHookJSONOutput => ({
  hookSpecificOutput:
    decision.kind === "allow"
      ? {
          hookEventName: "PreToolUse",
          permissionDecision: "allow",
          ...(decision.updatedInput ? { updatedInput: decision.updatedInput } : {}),
        }
      : {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: decision.reason,
        },
});

const deny = (reason: string): ToolDecision => ({ kind: "deny", reason });

const matchers = (hook: HookCallback): Array<HookCallbackMatcher> => [{ hooks: [hook] }];

interface JsonRpcRequest {
  readonly id?: string | number;
  readonly method: string;
  readonly params?: {
    readonly protocolVersion?: string;
    readonly name?: string;
    readonly arguments?: unknown;
  };
}

interface SdkServerTransport {
  onmessage?: (message: JsonRpcRequest) => void;
  start(): Promise<void>;
  send(message: unknown): Promise<void>;
}

const toolResult = (text: string, isError: boolean) => ({
  content: [{ type: "text", text }],
  isError,
});

/**
 * The profile's tools as an in-process MCP server. The SDK only calls
 * `connect(transport)` and exchanges JSON-RPC over that transport, so this
 * answers the four methods a tool server needs directly, with each tool's
 * JSON Schema as it is: the SDK's own `tool()` wants Zod shapes. A tool that
 * fails is an error result the model reads, never a protocol error.
 */
const crewToolServer = (
  tools: ReadonlyArray<ThreadTool>,
  runPromise: RunPromise,
): McpSdkServerConfigWithInstance => {
  const answer = async (request: JsonRpcRequest): Promise<Record<string, unknown>> => {
    switch (request.method) {
      case "initialize":
        return {
          result: {
            protocolVersion: request.params?.protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: "crew", version: "1.0.0" },
          },
        };
      case "ping":
        return { result: {} };
      case "tools/list":
        return {
          result: {
            tools: tools.map(({ name, description, inputSchema, inEveryRequest }) => ({
              name,
              description,
              inputSchema,
              ...(inEveryRequest === true ? { _meta: { "anthropic/alwaysLoad": true } } : {}),
            })),
          },
        };
      case "tools/call": {
        const name = request.params?.name;
        const tool = tools.find((candidate) => candidate.name === name);
        if (!tool) return { result: toolResult(`No tool named ${String(name)}.`, true) };
        const outcome = await runPromise(
          tool
            .run(request.params?.arguments ?? {})
            .pipe(
              Effect.catchCause(() =>
                Effect.succeed({ text: `${tool.name} failed.`, isError: true }),
              ),
            ),
        );
        return { result: toolResult(outcome.text, outcome.isError) };
      }
      default:
        return { error: { code: -32601, message: `Method not found: ${request.method}` } };
    }
  };
  const instance = {
    connect: async (transport: SdkServerTransport) => {
      // oxlint-disable-next-line unicorn/prefer-add-event-listener -- an MCP transport takes its one handler as this property; it has no addEventListener.
      transport.onmessage = (request) => {
        if (request.id === undefined) return;
        // A reply to a session that has since closed has nowhere to go.
        answer(request)
          .then((reply) => transport.send({ jsonrpc: "2.0", id: request.id, ...reply }))
          .catch(() => undefined);
      };
      await transport.start();
    },
  };
  return {
    type: "sdk",
    name: "crew",
    instance: instance as unknown as McpSdkServerConfigWithInstance["instance"],
  };
};

/**
 * The in-process tool server a thread with no profile adds beside zcp's, when the policy gives it
 * tools; none for a profiled thread, whose patch carries its own.
 */
export const claudeThreadToolServers = (
  policies: ThreadPolicies,
  setup: ClaudeThreadSetup | undefined,
  thread: Parameters<ThreadToolPolicy["toolsFor"]>[0],
  runPromise: RunPromise,
): Effect.Effect<Record<string, McpSdkServerConfigWithInstance>> =>
  setup !== undefined
    ? Effect.succeed({})
    : Effect.map(threadToolsFor(policies, thread), (tools) =>
        tools.length === 0 ? {} : { crew: crewToolServer(tools, runPromise) },
      );

/** How the adapter started the CLI session: a new conversation, or a resumed transcript. */
export type ClaudeSessionStart = "startup" | "resume";

/**
 * The hooks that tell the session what its thread is told. The CLI runs a process's own startup or
 * resume SessionStart before the SDK has registered any callback (measured
 * on CLI 2.1.283 with SDK 0.3.276: the callback never runs, while a
 * settings hook does), so that start is told with the
 * process's first prompt instead, and its context rides on that prompt.
 * Whichever of that start's two arrivals comes first wins; the other adds
 * nothing. Compaction and `/clear` happen mid-session and arrive through
 * SessionStart itself (`scripts/tryAgents.ts` asks it of the newest Claude
 * Code every night); a fork resumes a transcript, so it is told as a resume.
 * One that fails adds no context and the session goes on.
 */
const sessionHooks = (
  onSessionStart: NonNullable<ThreadToolProfile["onSessionStart"]>,
  runPromise: RunPromise,
  start: ClaudeSessionStart,
): Partial<Record<HookEvent, Array<HookCallbackMatcher>>> => {
  let started = false;
  const told = (source: ThreadSessionStart, hookEventName: "SessionStart" | "UserPromptSubmit") =>
    runPromise(
      onSessionStart(source).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("claude.session-start-failed", { cause }).pipe(Effect.as(undefined)),
        ),
        Effect.map((additionalContext): SyncHookJSONOutput =>
          additionalContext === undefined
            ? {}
            : { hookSpecificOutput: { hookEventName, additionalContext } },
        ),
      ),
    );
  const sessionStart: HookCallback = (input) => {
    if (input.hook_event_name !== "SessionStart") return Promise.resolve({});
    const source = input.source === "fork" ? "resume" : input.source;
    if (source === "startup" || source === "resume") {
      if (started) return Promise.resolve({});
      started = true;
    }
    return told(source, "SessionStart");
  };
  const prompt: HookCallback = (input) => {
    if (input.hook_event_name !== "UserPromptSubmit" || started) return Promise.resolve({});
    started = true;
    return told(start, "UserPromptSubmit");
  };
  return { SessionStart: matchers(sessionStart), UserPromptSubmit: matchers(prompt) };
};

/** A gated thread keeps its own memory, and its hooks run whatever the person's settings say. */
const GATED_SETTINGS = { autoMemoryEnabled: false, disableAllHooks: false } as const;

/**
 * A profiled thread's contribution to the adapter's options: the project's
 * guidance and the session context to append, its settings, the hooks that
 * decide every tool call and tell the session what its thread is told, its in-process tools and its
 * spend cap. `applyClaudeQueryOptionsPatch` folds it into the adapter's own
 * options. Every callback resolves — a failing or silent `decideTool`
 * becomes a deny, a failing `onSessionStart` adds nothing — so no hook ever
 * rejects into the CLI.
 */
export function claudeQueryOptionsPatch(
  { profile, guidance }: ClaudeThreadSetup,
  runPromise: RunPromise,
  start: ClaudeSessionStart,
): Partial<ClaudeQueryOptions> {
  const preToolUse: HookCallback = (input) =>
    input.hook_event_name !== "PreToolUse"
      ? Promise.resolve({})
      : runPromise(
          profile
            .decideTool({
              toolName: input.tool_name,
              input: input.tool_input,
              toolUseId: input.tool_use_id,
              sessionId: input.session_id,
            })
            .pipe(
              Effect.catchCause(() => Effect.succeed(deny("The tool gate failed."))),
              Effect.timeoutOrElse({
                duration: DECIDE_TOOL_TIMEOUT,
                orElse: () => Effect.succeed(deny("The tool gate gave no decision in time.")),
              }),
              Effect.map(preToolUseOutput),
            ),
        );
  const hooks: Partial<Record<HookEvent, Array<HookCallbackMatcher>>> = {
    PreToolUse: matchers(preToolUse),
    ...(profile.onSessionStart ? sessionHooks(profile.onSessionStart, runPromise, start) : {}),
  };
  return {
    systemPrompt: {
      type: "preset",
      preset: "claude_code",
      append: [guidance, profile.sessionContext].filter((part) => part !== undefined).join("\n\n"),
    },
    settings: {
      ...GATED_SETTINGS,
      ...(profile.contextWindow === undefined ? {} : { autoCompactWindow: profile.contextWindow }),
    },
    hooks,
    ...(profile.tools.length > 0
      ? { mcpServers: { crew: crewToolServer(profile.tools, runPromise) } }
      : {}),
    ...(profile.unlistedTools === undefined ? {} : { disallowedTools: [...profile.unlistedTools] }),
  };
}

type PresetSystemPrompt = Extract<ClaudeQueryOptions["systemPrompt"], { type: "preset" }>;

const presetOf = (prompt: ClaudeQueryOptions["systemPrompt"]): PresetSystemPrompt | undefined =>
  typeof prompt === "object" && !Array.isArray(prompt) && prompt.type === "preset"
    ? prompt
    : undefined;

const settingsOf = (settings: ClaudeQueryOptions["settings"]) =>
  typeof settings === "object" ? settings : {};

/**
 * The adapter's options with a profiled thread's patch folded in. Two keys
 * merge rather than replace: a preset prompt's `append` follows the
 * adapter's own (its runtime instructions stay first), and `settings` are
 * laid over the adapter's. Every other patch key replaces.
 */
export function applyClaudeQueryOptionsPatch(
  base: ClaudeQueryOptions,
  patch: Partial<ClaudeQueryOptions>,
): ClaudeQueryOptions {
  const basePrompt = presetOf(base.systemPrompt);
  const patchPrompt = presetOf(patch.systemPrompt);
  return {
    ...base,
    ...patch,
    ...(basePrompt && patchPrompt
      ? {
          systemPrompt: {
            ...basePrompt,
            append: [basePrompt.append, patchPrompt.append].filter(Boolean).join("\n\n"),
          },
        }
      : {}),
    ...(patch.settings
      ? { settings: { ...settingsOf(base.settings), ...settingsOf(patch.settings) } }
      : {}),
  };
}
