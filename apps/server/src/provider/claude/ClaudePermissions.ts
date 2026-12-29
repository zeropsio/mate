import type {
  CanUseTool,
  PermissionResult,
  PermissionUpdate,
  SettingSource,
} from "@anthropic-ai/claude-agent-sdk";
import {
  ApprovalRequestId,
  type ProviderApprovalDecision,
  type UserInputQuestion,
  type UserInputResolution,
  userInputResolution,
} from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import type { ClaudeAdapterShape } from "../Services/ClaudeAdapter.ts";
import {
  PROVIDER,
  type PendingApproval,
  type PendingUserInput,
  type ClaudeSessionContext,
  type ClaudeAdapterKit,
  asCanonicalTurnId,
  asRuntimeRequestId,
  nativeProviderRefs,
} from "./ClaudeSessionState.ts";
import {
  classifyRequestType,
  summarizeToolRequest,
  extractExitPlanModePlan,
} from "./ClaudeToolItems.ts";
import { helperOfCall } from "./ClaudeTasks.ts";
import type { ClaudeRuntimeEmit } from "./ClaudeRuntimeEmit.ts";
import { ZCP_READ_ONLY_TOOLS } from "../../zcpReadOnlyTools.ts";
import { PLAN_IS_EMPTY, PLAN_IS_SEEN } from "../proposedPlan.ts";
import { SESSION_APPROVAL_OPTIONS } from "../sessionApprovalOptions.ts";

/**
 * The settings a session reads as sources: the person's own and the project's.
 * Not `local` (`.claude/settings.local.json`): zcp writes `mcp__zerops__*`
 * allow there for every agent it sets up, and Claude Code applies an allow rule
 * before `canUseTool`, so a supervised session would deploy, set env or delete
 * unasked. The rest of that file still holds (`localSettingsWithoutAllow`). In
 * a Mate the runtime mode is the person's permission rule; the session's own
 * approvals stay in the session (`toSessionPermissionUpdates`).
 */
export const CLAUDE_SETTING_SOURCES = [
  "user",
  "project",
] as const satisfies ReadonlyArray<SettingSource>;

/**
 * What a session keeps of the workspace's `.claude/settings.local.json`, passed
 * as its own settings: everything but the rules that allow a tool or set the
 * mode. A person's deny and ask rules, skill switches and hooks hold as when the
 * file was a source; zcp's blanket allow does not. A missing file, or one that
 * is not a JSON object, keeps nothing.
 */
export function localSettingsWithoutAllow(text: string | undefined): Record<string, unknown> {
  const parsed = parseJsonObject(text);
  if (parsed === undefined) return {};
  const { permissions, ...rest } = parsed;
  const rules = typeof permissions === "string" ? undefined : parseJsonObject(permissions);
  if (rules === undefined) return rest;
  const kept = Object.fromEntries(
    Object.entries(rules).filter(([key]) => key !== "allow" && key !== "defaultMode"),
  );
  return Object.keys(kept).length > 0 ? { ...rest, permissions: kept } : rest;
}

function parseJsonObject(value: unknown): Record<string, unknown> | undefined {
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : undefined;
}

/** What a session runs unasked in every mode: zcp's tools that only read. */
export const CLAUDE_PRE_APPROVED_TOOLS: ReadonlyArray<string> = [...ZCP_READ_ONLY_TOOLS].map(
  (tool) => `mcp__zerops__${tool}`,
);

/**
 * Permission updates applied for an "Always allow this session" decision.
 *
 * Claude Code's suggestions are reused when present but rescoped to
 * `destination: "session"` — echoing them verbatim would persist the
 * session-only choice as a permanent rule (suggestions typically target
 * `localSettings`, i.e. `.claude/settings.local.json`). When Claude Code
 * offers no suggestion — common for MCP tools — fall back to a whole-tool
 * session allow rule so the decision still sticks for the session instead of
 * silently degrading into a one-shot accept.
 */
function toSessionPermissionUpdates(
  toolName: string,
  suggestions: ReadonlyArray<PermissionUpdate> | undefined,
): Array<PermissionUpdate> {
  const sessionScoped = (suggestions ?? []).map((suggestion): PermissionUpdate => ({
    ...suggestion,
    destination: "session",
  }));
  if (sessionScoped.length > 0) {
    return sessionScoped;
  }
  return [
    {
      type: "addRules",
      rules: [{ toolName }],
      behavior: "allow",
      destination: "session",
    },
  ];
}

/** One session's answers to Claude's permission and question callbacks. */
export const makeClaudeSessionPermissions = (
  kit: ClaudeAdapterKit,
  parts: { readonly runtimeEmit: ClaudeRuntimeEmit },
  session: {
    readonly input: Parameters<ClaudeAdapterShape["startSession"]>[0];
    readonly contextRef: Ref.Ref<ClaudeSessionContext | undefined>;
    readonly pendingApprovals: Map<ApprovalRequestId, PendingApproval>;
    readonly pendingUserInputs: Map<ApprovalRequestId, PendingUserInput>;
    readonly runFork: ReturnType<typeof Effect.runForkWith<never>>;
    readonly runPromise: ReturnType<typeof Effect.runPromiseWith<never>>;
  },
) => {
  const { randomUUIDv4, makeEventStamp, offerRuntimeEvent } = kit;
  const { emitProposedPlanCompleted } = parts.runtimeEmit;
  const { input, contextRef, pendingApprovals, pendingUserInputs, runFork, runPromise } = session;

  /**
   * Handle AskUserQuestion tool calls by emitting a `user-input.requested`
   * runtime event and waiting for the user to respond via `respondToUserInput`.
   */
  const handleAskUserQuestion = Effect.fn("handleAskUserQuestion")(function* (
    context: ClaudeSessionContext,
    toolInput: Record<string, unknown>,
    callbackOptions: {
      readonly signal: AbortSignal;
      readonly toolUseID?: string;
    },
  ) {
    const requestId = ApprovalRequestId.make(yield* randomUUIDv4);

    // Parse questions from the SDK's AskUserQuestion input.
    // `id` MUST equal the full question text — Claude SDK >= 2.1.121 looks
    // up answers by question text in `mapToolResultToToolResultBlockParam`,
    // so the key the UI uses to keep its draft answer must match the SDK's
    // expected lookup key. See https://github.com/pingdotgg/t3code/issues/2388
    const rawQuestions = Array.isArray(toolInput.questions) ? toolInput.questions : [];
    const questions: Array<UserInputQuestion> = rawQuestions.map(
      (q: Record<string, unknown>, idx: number) => ({
        id: typeof q.question === "string" && q.question.length > 0 ? q.question : `q-${idx}`,
        header: typeof q.header === "string" ? q.header : `Question ${idx + 1}`,
        question: typeof q.question === "string" ? q.question : "",
        options: Array.isArray(q.options)
          ? q.options.map((opt: Record<string, unknown>) => ({
              label: typeof opt.label === "string" ? opt.label : "",
              description: typeof opt.description === "string" ? opt.description : "",
            }))
          : [],
        multiSelect: typeof q.multiSelect === "boolean" ? q.multiSelect : false,
      }),
    );

    const resolution = yield* Deferred.make<UserInputResolution>();
    const told = yield* Deferred.make<void>();
    const cancel = Effect.suspend(() => {
      if (!pendingUserInputs.delete(requestId)) return Effect.void;
      return Deferred.succeed(resolution, userInputResolution("cancelled")).pipe(
        Effect.andThen(Deferred.await(told)),
      );
    });
    const asker =
      callbackOptions.toolUseID === undefined
        ? undefined
        : context.subagentToolParents.get(callbackOptions.toolUseID);
    const pendingInput: PendingUserInput = {
      questions,
      resolution,
      cancel,
      aborted: false,
      ...(asker === undefined && context.turnState ? { turnId: context.turnState.turnId } : {}),
    };

    // Emit user-input.requested so the UI can present the questions.
    const requestedStamp = yield* makeEventStamp();
    yield* offerRuntimeEvent({
      type: "user-input.requested",
      eventId: requestedStamp.eventId,
      provider: PROVIDER,
      createdAt: requestedStamp.createdAt,
      threadId: context.session.threadId,
      ...(context.turnState
        ? {
            turnId: asCanonicalTurnId(context.turnState.turnId),
          }
        : {}),
      requestId: asRuntimeRequestId(requestId),
      payload: { questions },
      providerRefs: nativeProviderRefs(context, {
        providerItemId: callbackOptions.toolUseID,
      }),
      raw: {
        source: "claude.sdk.permission",
        method: "canUseTool/AskUserQuestion",
        payload: {
          toolName: "AskUserQuestion",
          input: toolInput,
        },
      },
    });

    pendingUserInputs.set(requestId, pendingInput);

    // Handle abort (e.g. turn interrupted while waiting for user input): the
    // stream cancels it at the CLI's next message.
    const onAbort = () => {
      pendingInput.aborted = true;
    };
    callbackOptions.signal.addEventListener("abort", onAbort, {
      once: true,
    });
    // The signal may have aborted during the awaited event emissions
    // above, before the listener existed.
    if (callbackOptions.signal.aborted) onAbort();

    const resolved = yield* Deferred.await(resolution);
    callbackOptions.signal.removeEventListener("abort", onAbort);

    const resolvedStamp = yield* makeEventStamp();
    yield* offerRuntimeEvent({
      type: "user-input.resolved",
      eventId: resolvedStamp.eventId,
      provider: PROVIDER,
      createdAt: resolvedStamp.createdAt,
      threadId: context.session.threadId,
      ...(context.turnState
        ? {
            turnId: asCanonicalTurnId(context.turnState.turnId),
          }
        : {}),
      requestId: asRuntimeRequestId(requestId),
      payload: resolved,
      providerRefs: nativeProviderRefs(context, {
        providerItemId: callbackOptions.toolUseID,
      }),
      raw: {
        source: "claude.sdk.permission",
        method: "canUseTool/AskUserQuestion/resolved",
        payload: resolved,
      },
    }).pipe(Effect.ensuring(Deferred.succeed(told, undefined)));

    if (resolved.how === "cancelled") {
      return {
        behavior: "deny",
        message: "User cancelled tool execution.",
      } satisfies PermissionResult;
    }

    // Return the answers to the SDK in the expected format:
    // { questions: [...], answers: { questionText: selectedLabel } }
    return {
      behavior: "allow",
      updatedInput: {
        questions: toolInput.questions,
        answers: resolved.answers,
      },
    } satisfies PermissionResult;
  });

  const canUseToolEffect = Effect.fn("canUseTool")(function* (
    toolName: Parameters<CanUseTool>[0],
    toolInput: Parameters<CanUseTool>[1],
    callbackOptions: Parameters<CanUseTool>[2],
  ) {
    const context = yield* Ref.get(contextRef);
    if (!context) {
      return {
        behavior: "deny",
        message: "Claude session context is unavailable.",
      } satisfies PermissionResult;
    }

    // Handle AskUserQuestion: surface clarifying questions to the
    // user via the user-input runtime event channel, regardless of
    // runtime mode (plan mode relies on this heavily).
    if (toolName === "AskUserQuestion") {
      return yield* handleAskUserQuestion(context, toolInput, callbackOptions);
    }

    if (toolName === "ExitPlanMode") {
      // A helper's plan is its answer to the agent that sent it, not a message to the person.
      if (callbackOptions.agentID !== undefined) {
        return {
          behavior: "deny",
          message:
            "Nobody approves a subagent's plan. Return the whole plan as your final reply to the agent that started you.",
        } satisfies PermissionResult;
      }
      const planMarkdown = extractExitPlanModePlan(toolInput);
      if (planMarkdown) {
        yield* emitProposedPlanCompleted(context, {
          planMarkdown,
          toolUseId: callbackOptions.toolUseID,
          rawSource: "claude.sdk.permission",
          rawMethod: "canUseTool/ExitPlanMode",
          rawPayload: {
            toolName,
            input: toolInput,
          },
        });
      }

      return {
        behavior: "deny",
        message: planMarkdown ? PLAN_IS_SEEN : PLAN_IS_EMPTY,
      } satisfies PermissionResult;
    }

    const runtimeMode = input.runtimeMode ?? "full-access";
    if (runtimeMode === "full-access") {
      return {
        behavior: "allow",
        updatedInput: toolInput,
      } satisfies PermissionResult;
    }

    const requestId = ApprovalRequestId.make(yield* randomUUIDv4);
    const requestType = classifyRequestType(toolName);
    const detail = summarizeToolRequest(toolName, toolInput, "whole");
    const decisionDeferred = yield* Deferred.make<ProviderApprovalDecision>();
    // A helper's call asks too, often after the turn that started it ended: it names its
    // helper as its calls do, so the person is asked on that helper's card.
    const parentToolUseId = context.subagentToolParents.get(callbackOptions.toolUseID);
    const agentId = helperOfCall(context.taskAgents, parentToolUseId) ?? callbackOptions.agentID;
    const pendingApproval: PendingApproval = {
      requestType,
      detail,
      decision: decisionDeferred,
      ...(callbackOptions.suggestions ? { suggestions: callbackOptions.suggestions } : {}),
      ...(parentToolUseId === undefined && agentId === undefined && context.turnState
        ? { turnId: context.turnState.turnId }
        : {}),
    };
    const requestedStamp = yield* makeEventStamp();
    yield* offerRuntimeEvent({
      type: "request.opened",
      eventId: requestedStamp.eventId,
      provider: PROVIDER,
      createdAt: requestedStamp.createdAt,
      threadId: context.session.threadId,
      ...(context.turnState ? { turnId: asCanonicalTurnId(context.turnState.turnId) } : {}),
      requestId: asRuntimeRequestId(requestId),
      payload: {
        requestType,
        detail,
        options: SESSION_APPROVAL_OPTIONS,
        ...(agentId ? { agentId } : {}),
        ...(parentToolUseId ? { parentToolUseId } : {}),
        args: {
          toolName,
          input: toolInput,
          ...(callbackOptions.toolUseID ? { toolUseId: callbackOptions.toolUseID } : {}),
        },
      },
      providerRefs: nativeProviderRefs(context, {
        providerItemId: callbackOptions.toolUseID,
      }),
      raw: {
        source: "claude.sdk.permission",
        method: "canUseTool/request",
        payload: {
          toolName,
          input: toolInput,
        },
      },
    });

    pendingApprovals.set(requestId, pendingApproval);

    const onAbort = () => {
      if (!pendingApprovals.has(requestId)) {
        return;
      }
      pendingApprovals.delete(requestId);
      runFork(Deferred.succeed(decisionDeferred, "cancel"));
    };

    callbackOptions.signal.addEventListener("abort", onAbort, {
      once: true,
    });
    // Same late-listener race as handleAskUserQuestion: the signal may
    // have aborted while the request event emissions were awaited.
    if (callbackOptions.signal.aborted) {
      onAbort();
    }

    const decision = yield* Deferred.await(decisionDeferred);
    pendingApprovals.delete(requestId);

    const resolvedStamp = yield* makeEventStamp();
    yield* offerRuntimeEvent({
      type: "request.resolved",
      eventId: resolvedStamp.eventId,
      provider: PROVIDER,
      createdAt: resolvedStamp.createdAt,
      threadId: context.session.threadId,
      ...(context.turnState ? { turnId: asCanonicalTurnId(context.turnState.turnId) } : {}),
      requestId: asRuntimeRequestId(requestId),
      payload: {
        requestType,
        decision,
      },
      providerRefs: nativeProviderRefs(context, {
        providerItemId: callbackOptions.toolUseID,
      }),
      raw: {
        source: "claude.sdk.permission",
        method: "canUseTool/decision",
        payload: {
          decision,
        },
      },
    });

    if (decision === "accept" || decision === "acceptForSession") {
      return {
        behavior: "allow",
        updatedInput: toolInput,
        ...(decision === "acceptForSession"
          ? {
              updatedPermissions: toSessionPermissionUpdates(toolName, pendingApproval.suggestions),
            }
          : {}),
      } satisfies PermissionResult;
    }

    return {
      behavior: "deny",
      message:
        decision === "cancel" ? "User cancelled tool execution." : "User declined tool execution.",
    } satisfies PermissionResult;
  });

  const canUseTool: CanUseTool = (toolName, toolInput, callbackOptions) =>
    runPromise(canUseToolEffect(toolName, toolInput, callbackOptions));
  return { canUseTool };
};
