import {
  ApprovalRequestId,
  EventId,
  ProviderDriverKind,
  ProviderInstanceId,
  RuntimeRequestId,
  RuntimeTaskId,
  TurnId,
  type AntigravitySettings,
  type ProviderApprovalDecision,
  type ProviderRuntimeEvent,
  type ProviderSession,
  type RuntimeMode,
  type ProviderUserInputAnswers,
  type RuntimeTaskStatus,
  type ThreadId,
  type TurnCompletedPayload,
  type UserInputQuestion,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SynchronizedRef from "effect/SynchronizedRef";
import * as EffectAcpErrors from "effect-acp/errors";
import type * as EffectAcpSchema from "effect-acp/compat";

import { ServerConfig } from "../../config.ts";
import { makePersonaReader } from "../../personaInstructions.ts";
import { ServerSettingsService } from "../../serverSettings.ts";
import { isCompactTurn } from "../compactCommand.ts";
import { buildRuntimeInstructions } from "../RuntimeInstructions.ts";
import {
  ProviderAdapterRequestError,
  ProviderAdapterSessionClosedError,
  ProviderAdapterSessionNotFoundError,
  ProviderAdapterValidationError,
  type ProviderAdapterError,
  ProviderAdapterTurnEndedError,
} from "../Errors.ts";
import { mapAcpToAdapterError, profiledThreadDirectory } from "../acp/AcpAdapterSupport.ts";
import {
  makeAcpAssistantItemEvent,
  makeAcpContentDeltaEvent,
  makeAcpContextUsageEvent,
  makeAcpPlanUpdatedEvent,
  makeAcpRequestOpenedEvent,
  makeAcpRequestResolvedEvent,
  makeAcpToolCallEvent,
  withAcpTurnUsage,
} from "../acp/AcpCoreRuntimeEvents.ts";
import { makeAcpTurnUsage } from "../../spi/responseUsage.ts";
import { makeAcpNativeLoggerFactory } from "../acp/AcpNativeLogging.ts";
import { parsePermissionRequest, type AcpToolCallState } from "../acp/AcpRuntimeModel.ts";
import type * as AcpSessionRuntime from "../acp/AcpSessionRuntime.ts";
import {
  ANTIGRAVITY_SIGN_IN_REQUIRED_MESSAGE,
  antigravityPermissionMode,
  antigravityModelOptions,
  applyAntigravityAcpModelSelection,
  antigravityTurnPrompt,
  buildAntigravityPrompt,
  isAntigravitySignInRequiredError,
  type AntigravityAcpRuntimeInput,
  resolveAntigravityModel,
} from "../acp/AntigravityAcpSupport.ts";
import {
  antigravityApprovalOptions,
  antigravityAskAnswer,
  antigravitySubagentOutput,
  antigravityWaitingQuestions,
  classifyAntigravitySubagentToolCall,
  extractAntigravityUserInputQuestion,
  isAntigravityAskPrint,
  isAntigravityOpenCommand,
  isAntigravitySubagentReplayStart,
  isAntigravityUserInputRequest,
  makeAntigravityUserInputResponse,
  normalizeAntigravityToolCall,
  noteAntigravityAsk,
  sanitizeAntigravityToolPayload,
  selectAntigravityPermissionOptionId,
} from "../acp/AntigravityProtocol.ts";
import { profiledRuntimeMode } from "../../spi/threadToolPolicy.ts";
import {
  acpTerminalReason,
  acpThreadSetup,
  acpThreadToolServers,
  acpTurnProfile,
  readAcpThreadPolicies,
} from "../../spi/acpThreadProfile.ts";
import type { ProviderAdapterShape } from "../Services/ProviderAdapter.ts";
import type { EventNdjsonLogger } from "./EventNdjsonLogger.ts";

const PROVIDER = ProviderDriverKind.make("antigravity");
const ResumeCursor = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  sessionId: Schema.NonEmptyString,
});
const decodeResumeCursor = Schema.decodeUnknownOption(ResumeCursor);
const isAcpError = Schema.is(EffectAcpErrors.AcpError);

type Adapter = ProviderAdapterShape<ProviderAdapterError>;
type Runtime = Pick<
  AcpSessionRuntime.AcpSessionRuntime["Service"],
  | "handleRequestPermission"
  | "handleReadTextFile"
  | "handleWriteTextFile"
  | "start"
  | "setMode"
  | "setModel"
  | "getConfigOptions"
  | "getEvents"
  | "drainEvents"
  | "openAssistantUpdates"
  | "prompt"
  | "cancel"
>;
type NativePermission = EffectAcpSchema.RequestPermissionRequest;
type NativePermissionResponse = EffectAcpSchema.RequestPermissionResponse;

function mapAntigravityError(threadId: ThreadId, method: string, cause: EffectAcpErrors.AcpError) {
  return isAntigravitySignInRequiredError(cause)
    ? new ProviderAdapterRequestError({
        provider: PROVIDER,
        method,
        detail: ANTIGRAVITY_SIGN_IN_REQUIRED_MESSAGE,
        cause,
      })
    : mapAcpToAdapterError(PROVIDER, threadId, method, cause);
}

export interface AntigravityAdapterOptions {
  readonly instanceId: ProviderInstanceId;
  /** `runtimeMode` full access spawns agy approving every tool request itself. */
  readonly makeRuntime: (
    input: Omit<AntigravityAcpRuntimeInput, "spawn" | "childProcessSpawner"> & {
      readonly runtimeMode: RuntimeMode;
      readonly temporaryDirectory?: string;
    },
  ) => Effect.Effect<Runtime, EffectAcpErrors.AcpError, Scope.Scope>;
  readonly onSessionStarted?: (
    started: AcpSessionRuntime.AcpSessionRuntimeStartResult,
    cwd: string,
  ) => Effect.Effect<void>;
  readonly onAvailableCommands?: (
    commands: ReadonlyArray<EffectAcpSchema.AvailableCommand>,
    cwd: string,
  ) => Effect.Effect<void>;
  readonly onConfigOptionsUpdated?: (
    configOptions: ReadonlyArray<EffectAcpSchema.SessionConfigOption>,
  ) => Effect.Effect<void>;
  readonly onAuthRequired?: Effect.Effect<void>;
  /** Model the provider default alias selects, when the account offers it. */
  readonly defaultModel?: Effect.Effect<string | undefined>;
  readonly nativeEventLogger?: EventNdjsonLogger;
}

interface PendingApproval {
  readonly request: NativePermission;
  readonly response: Deferred.Deferred<{
    readonly decision: ProviderApprovalDecision;
    readonly result: NativePermissionResponse;
  }>;
}

/**
 * A question waiting on the person: one agy asks through the permission method, answered with
 * an option, or one its `ask_question` call asks, answered by the next prompt's text (none when
 * the question is called off).
 */
type PendingQuestion =
  | {
      readonly _tag: "permission";
      readonly request: NativePermission;
      readonly response: Deferred.Deferred<{
        readonly answers: ProviderUserInputAnswers;
        readonly result: NativePermissionResponse;
      }>;
    }
  | {
      readonly _tag: "ask";
      readonly questions: ReadonlyArray<UserInputQuestion>;
      readonly response: Deferred.Deferred<
        { readonly answers: ProviderUserInputAnswers; readonly text: string } | undefined
      >;
    };

interface OpenCommand {
  readonly toolCall: AcpToolCallState;
  readonly turnId: TurnId | undefined;
  readonly promoted: boolean;
}

interface OpenSubagent {
  readonly turnId: TurnId | undefined;
  readonly status: "pending" | "running" | undefined;
  readonly description?: string;
}

function subagentLinkage(toolCallId: string) {
  return {
    taskId: RuntimeTaskId.make(toolCallId),
    taskType: "subagent_batch",
    toolUseId: toolCallId,
    title: "Antigravity subagent batch",
  };
}

interface TurnIntent {
  readonly turnId: TurnId;
  readonly generation: number;
  settled: boolean;
}

/**
 * The turn of a reply agy starts by itself: a command that outlived its turn ended, and agy
 * answers on the session with no prompt open and no prompt response to end it. Every agy
 * reply ends with a `usage_update`; a silence ends it when none comes.
 */
interface SelfTurn {
  readonly turnId: TurnId;
  /** Output came since the reply's last `usage_update`: more of it is on its way. */
  replyOpen: boolean;
  /** Calls of the reply still running: a deploy is minutes of silence, never the reply's end. */
  readonly running: Set<string>;
  /** When the reply last said something: its words, a call's start or end, its usage. */
  lastReplyAt: number;
  /** Bumped by every update, so only the latest timer ends the turn. */
  clock: number;
}

/** After the reply's `usage_update`, an update this soon means it goes on. */
const SELF_TURN_SETTLE = Duration.seconds(3);
/** A model can stay silent this long inside a reply it started itself. */
const SELF_TURN_QUIET_LIMIT = Duration.minutes(2);

interface SessionContext {
  readonly threadId: ThreadId;
  readonly cwd: string;
  readonly nativeSessionId: string;
  readonly scope: Scope.Closeable;
  readonly runtime: Runtime;
  readonly promptLock: Semaphore.Semaphore;
  readonly stopLock: Semaphore.Semaphore;
  readonly commandLock: Semaphore.Semaphore;
  readonly approvals: Map<ApprovalRequestId, PendingApproval>;
  readonly questions: Map<ApprovalRequestId, PendingQuestion>;
  /** A crewmate's thread: its asks are the crew's, never raised to a person here. */
  readonly profiled: boolean;
  /** agy's `ask_question` calls the running prompt left waiting on an answer, by call. */
  readonly asks: Map<string, ReadonlyArray<Omit<UserInputQuestion, "id">>>;
  /** The agent's text item that only prints a waiting question: the person's card says it. */
  askPrint: string | undefined;
  readonly commands: Map<string, OpenCommand>;
  /** Keep only IDs after settlement or MCP exclusion so merged late updates cannot change identity. */
  readonly subagents: Map<string, OpenSubagent | "finished" | "mcp">;
  readonly turns: Array<{ id: TurnId; items: Array<unknown> }>;
  readonly turnUsage: ReturnType<typeof makeAcpTurnUsage>;
  session: ProviderSession;
  activeTurnId: TurnId | undefined;
  /** Set while the active turn is a reply agy started by itself. */
  selfTurn: SelfTurn | undefined;
  /** Set while a reply agy owes is let through and has not started: its first update opens it. */
  pendingWake: object | undefined;
  /** A command that outlived its turn ended during the active turn: agy may answer it after. */
  wakeAfterTurn: boolean;
  /** Results of such commands since the agent last caught up. */
  owedResults: number;
  promptFiber: Fiber.Fiber<EffectAcpSchema.PromptResponse, EffectAcpErrors.AcpError> | undefined;
  generation: number;
  stopped: boolean;
  closed: boolean;
  disconnected: boolean;
}

const CLIENT_FILE_MAX_BYTES = 8 * 1024 * 1024;

function isInsideRoot(path: Path.Path, root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  // `..env` is a file inside the root; only `..` itself or a `../` prefix leaves it.
  return (
    relative === "" ||
    (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  );
}

/**
 * Resolves an agent-supplied path and rejects anything outside the session roots. agy sends some
 * paths relative: they name a file in the session's folder, not in the server's.
 */
const resolveClientFilePath = Effect.fn("AntigravityAdapter.resolveClientFilePath")(
  function* (input: {
    readonly fileSystem: FileSystem.FileSystem;
    readonly path: Path.Path;
    readonly cwd: string;
    readonly allowedRoots: ReadonlyArray<string>;
    readonly requestPath: string;
  }) {
    const { path } = input;
    const resolved = path.resolve(input.cwd, input.requestPath);
    const outside = EffectAcpErrors.AcpRequestError.invalidParams(
      `Path '${input.requestPath}' is outside the session workspace.`,
    );
    // Canonicalize the deepest existing ancestor, so neither a linked leaf nor a link above
    // missing directories can escape the workspace.
    let candidate = resolved;
    const missingSuffix: Array<string> = [];
    let real: string;
    while (true) {
      const canonical = yield* input.fileSystem.realPath(candidate).pipe(Effect.option);
      if (Option.isSome(canonical)) {
        real = path.join(canonical.value, ...missingSuffix);
        break;
      }
      // Walk up only past missing entries, never dangling or unreadable links.
      const entryExists = yield* input.fileSystem.readLink(candidate).pipe(
        Effect.as(true),
        Effect.catch(() => input.fileSystem.exists(candidate)),
        Effect.orElseSucceed(() => true),
      );
      const parent = path.dirname(candidate);
      if (entryExists || parent === candidate) return yield* outside;
      missingSuffix.unshift(path.basename(candidate));
      candidate = parent;
    }
    const roots = yield* Effect.forEach(input.allowedRoots, (root) =>
      input.fileSystem.realPath(root).pipe(Effect.orElseSucceed(() => root)),
    );
    if (!roots.some((root) => isInsideRoot(path, root, real))) {
      return yield* outside;
    }
    return real;
  },
);

const readClientTextFile = Effect.fn("AntigravityAdapter.readClientTextFile")(function* (input: {
  readonly fileSystem: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly cwd: string;
  readonly allowedRoots: ReadonlyArray<string>;
  readonly request: EffectAcpSchema.ReadTextFileRequest;
}): Effect.fn.Return<EffectAcpSchema.ReadTextFileResponse, EffectAcpErrors.AcpError> {
  const filePath = yield* resolveClientFilePath({ ...input, requestPath: input.request.path });
  const info = yield* input.fileSystem
    .stat(filePath)
    .pipe(
      Effect.mapError(() =>
        EffectAcpErrors.AcpRequestError.resourceNotFound(`File '${input.request.path}' not found.`),
      ),
    );
  if (info.type !== "File" || Number(info.size) > CLIENT_FILE_MAX_BYTES) {
    return yield* EffectAcpErrors.AcpRequestError.invalidParams(
      `File '${input.request.path}' is not a readable text file under ${CLIENT_FILE_MAX_BYTES} bytes.`,
    );
  }
  const text = yield* input.fileSystem
    .readFileString(filePath)
    .pipe(
      Effect.mapError(() =>
        EffectAcpErrors.AcpRequestError.internalError(`Could not read '${input.request.path}'.`),
      ),
    );
  const line = input.request.line ?? undefined;
  const limit = input.request.limit ?? undefined;
  if (line === undefined && limit === undefined) {
    return { content: text };
  }
  // ACP lines are 1-indexed. `limit` is a line count.
  const lines = text.split("\n");
  const start = Math.max(0, (line ?? 1) - 1);
  const end = limit === undefined ? lines.length : Math.min(lines.length, start + limit);
  return { content: lines.slice(start, end).join("\n") };
});

const writeClientTextFile = Effect.fn("AntigravityAdapter.writeClientTextFile")(function* (input: {
  readonly fileSystem: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly cwd: string;
  readonly allowedRoots: ReadonlyArray<string>;
  readonly request: EffectAcpSchema.WriteTextFileRequest;
}): Effect.fn.Return<EffectAcpSchema.WriteTextFileResponse, EffectAcpErrors.AcpError> {
  const filePath = yield* resolveClientFilePath({ ...input, requestPath: input.request.path });
  yield* input.fileSystem.makeDirectory(input.path.dirname(filePath), { recursive: true }).pipe(
    Effect.andThen(input.fileSystem.writeFileString(filePath, input.request.content)),
    Effect.mapError(() =>
      EffectAcpErrors.AcpRequestError.internalError(`Could not write '${input.request.path}'.`),
    ),
  );
  return {};
});

/** Keeps one official ACP process per thread and drains a cancelled prompt before steering. */
export const makeAntigravityAdapter = Effect.fn("makeAntigravityAdapter")(function* (
  settings: AntigravitySettings,
  options: AntigravityAdapterOptions,
) {
  const crypto = yield* SecureRandom.SecureRandom;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const serverConfig = yield* ServerConfig;
  const readPersona = yield* makePersonaReader(yield* ServerSettingsService);
  const threadPolicies = yield* readAcpThreadPolicies;
  const ownerScope = yield* Effect.scope;
  const makeNativeLoggers = yield* makeAcpNativeLoggerFactory();
  const sessions = new Map<ThreadId, SessionContext>();
  const locks = yield* SynchronizedRef.make(new Map<ThreadId, Semaphore.Semaphore>());
  const events = yield* PubSub.unbounded<ProviderRuntimeEvent>();
  const nowIso = Effect.map(DateTime.now, DateTime.formatIso);
  const randomId = crypto.uuidV4().pipe(
    Effect.mapError(
      (cause) =>
        new ProviderAdapterRequestError({
          provider: PROVIDER,
          method: "crypto/randomUUIDv4",
          detail: "Could not create an Antigravity event ID.",
          cause,
        }),
    ),
  );
  const stamp = Effect.all({
    eventId: Effect.map(randomId, EventId.make),
    createdAt: nowIso,
  });
  const emit = (event: ProviderRuntimeEvent) => {
    const context = sessions.get(event.threadId);
    return PubSub.publishAll(
      events,
      withAcpTurnUsage(
        event,
        context && {
          turnUsage: context.turnUsage,
          nativeThreadId: context.nativeSessionId,
          model: context.session.model,
        },
      ),
    ).pipe(Effect.asVoid);
  };

  const withThreadLock = <A, E, R>(threadId: ThreadId, task: Effect.Effect<A, E, R>) =>
    SynchronizedRef.modifyEffect(locks, (current) => {
      const existing = current.get(threadId);
      if (existing) return Effect.succeed([existing, current] as const);
      return Semaphore.make(1).pipe(
        Effect.map((lock) => [lock, new Map(current).set(threadId, lock)] as const),
      );
    }).pipe(Effect.flatMap((lock) => lock.withPermit(task)));

  const requireSession = (threadId: ThreadId) => {
    const context = sessions.get(threadId);
    return context && !context.stopped
      ? Effect.succeed(context)
      : Effect.fail(new ProviderAdapterSessionNotFoundError({ provider: PROVIDER, threadId }));
  };

  const cancelRequests = Effect.fn("AntigravityAdapter.cancelRequests")(function* (
    context: SessionContext,
  ) {
    for (const pending of context.approvals.values()) {
      yield* Deferred.succeed(pending.response, {
        decision: "cancel",
        result: { outcome: { outcome: "cancelled" } },
      });
    }
    for (const pending of context.questions.values()) {
      if (pending._tag === "ask") yield* Deferred.succeed(pending.response, undefined);
      else
        yield* Deferred.succeed(pending.response, {
          answers: {},
          result: { outcome: { outcome: "cancelled" } },
        });
    }
  });

  const finishBackgroundCommands = (context: SessionContext) =>
    context.commandLock.withPermit(
      Effect.gen(function* () {
        for (const [id, command] of context.commands) {
          if (!command.promoted) continue;
          yield* emit({
            type: "task.completed",
            ...(yield* stamp),
            provider: PROVIDER,
            threadId: context.threadId,
            turnId: command.turnId,
            payload: {
              taskId: RuntimeTaskId.make(id),
              taskType: "local_bash",
              toolUseId: id,
              status: "stopped",
            },
          });
        }
        context.commands.clear();
      }),
    );

  const finishSubagents = (
    context: SessionContext,
    status: Extract<RuntimeTaskStatus, "cancelled" | "failed" | "idle">,
    error?: string,
  ) =>
    context.commandLock.withPermit(
      Effect.gen(function* () {
        for (const [id, subagent] of context.subagents) {
          if (subagent === "finished" || subagent === "mcp") continue;
          yield* emit({
            type: "task.updated",
            ...(yield* stamp),
            provider: PROVIDER,
            threadId: context.threadId,
            turnId: subagent.turnId,
            payload: {
              ...subagentLinkage(id),
              status,
              ...(status === "idle"
                ? {
                    description: "Turn ended. Individual agent status is unavailable.",
                    timelineBypass: true,
                  }
                : {}),
              ...(error ? { error } : {}),
            },
          });
          context.subagents.set(id, "finished");
        }
      }),
    );

  const stopContext = (context: SessionContext) =>
    context.stopLock
      .withPermit(
        Effect.gen(function* () {
          if (context.closed) return;
          context.stopped = true;
          yield* Effect.gen(function* () {
            yield* cancelRequests(context);
            if (context.promptFiber && !context.disconnected) {
              yield* Effect.ignore(context.runtime.cancel);
            }
          }).pipe(Effect.ensuring(Scope.close(context.scope, Exit.void)));
          context.closed = true;
          if (sessions.get(context.threadId) === context) sessions.delete(context.threadId);
          yield* finishBackgroundCommands(context);
          yield* finishSubagents(
            context,
            context.disconnected ? "failed" : "cancelled",
            context.disconnected ? "Antigravity process stopped." : undefined,
          );
          context.subagents.clear();
          yield* emit({
            type: "session.exited",
            ...(yield* stamp),
            provider: PROVIDER,
            threadId: context.threadId,
            payload: {
              exitKind: context.disconnected ? "error" : "graceful",
              ...(context.disconnected ? { reason: "Antigravity process stopped." } : {}),
            },
          });
        }),
      )
      .pipe(Effect.uninterruptible);

  const handlePermission = Effect.fn("AntigravityAdapter.handlePermission")(function* (
    context: SessionContext,
    request: NativePermission,
  ): Effect.fn.Return<NativePermissionResponse, ProviderAdapterError> {
    if (context.stopped || request.sessionId !== context.nativeSessionId) {
      return { outcome: { outcome: "cancelled" } };
    }
    const requestId = ApprovalRequestId.make(yield* randomId);
    const runtimeRequestId = RuntimeRequestId.make(requestId);
    const turnId = context.activeTurnId;
    const rawPayload = sanitizeAntigravityToolPayload(request);

    if (isAntigravityUserInputRequest(request)) {
      const question = extractAntigravityUserInputQuestion(request);
      if (!question) return { outcome: { outcome: "cancelled" } };
      const response = yield* Deferred.make<{
        answers: ProviderUserInputAnswers;
        result: NativePermissionResponse;
      }>();
      context.questions.set(requestId, { _tag: "permission", request, response });
      return yield* Effect.gen(function* () {
        yield* emit({
          type: "user-input.requested",
          ...(yield* stamp),
          provider: PROVIDER,
          threadId: context.threadId,
          turnId,
          requestId: runtimeRequestId,
          payload: { questions: [question] },
          raw: { source: "acp.jsonrpc", method: "session/request_permission", payload: rawPayload },
        });
        const answer = yield* Deferred.await(response);
        yield* emit({
          type: "user-input.resolved",
          ...(yield* stamp),
          provider: PROVIDER,
          threadId: context.threadId,
          turnId,
          requestId: runtimeRequestId,
          payload: { answers: answer.answers },
        });
        return answer.result;
      }).pipe(Effect.ensuring(Effect.sync(() => context.questions.delete(requestId))));
    }

    const response = yield* Deferred.make<{
      decision: ProviderApprovalDecision;
      result: NativePermissionResponse;
    }>();
    context.approvals.set(requestId, { request, response });
    const parsed = parsePermissionRequest(request);
    const toolCall = parsed.toolCall ? normalizeAntigravityToolCall(parsed.toolCall) : undefined;
    const permissionRequest = {
      ...parsed,
      ...(toolCall ? { toolCall } : {}),
      detail:
        toolCall?.command ??
        toolCall?.detail ??
        toolCall?.title ??
        "Antigravity requests permission.",
    };
    return yield* Effect.gen(function* () {
      yield* emit(
        makeAcpRequestOpenedEvent({
          stamp: yield* stamp,
          provider: PROVIDER,
          threadId: context.threadId,
          turnId,
          requestId: runtimeRequestId,
          permissionRequest,
          approvalOptions: antigravityApprovalOptions(request),
          detail: permissionRequest.detail ?? "Antigravity requests permission.",
          args: rawPayload,
          source: "acp.jsonrpc",
          method: "session/request_permission",
          rawPayload,
        }),
      );
      const answer = yield* Deferred.await(response);
      yield* emit(
        makeAcpRequestResolvedEvent({
          stamp: yield* stamp,
          provider: PROVIDER,
          threadId: context.threadId,
          turnId,
          requestId: runtimeRequestId,
          permissionRequest,
          decision: answer.decision,
        }),
      );
      return answer.result;
    }).pipe(Effect.ensuring(Effect.sync(() => context.approvals.delete(requestId))));
  });

  const handleEvent = Effect.fn("AntigravityAdapter.handleEvent")(function* (
    context: SessionContext,
    event: AcpSessionRuntime.AcpSessionRuntimeEvent,
  ) {
    if (event._tag === "EventStreamBarrier") {
      yield* Deferred.succeed(event.acknowledge, undefined);
      return;
    }
    if (context.stopped) return;
    if (context.pendingWake !== undefined && isWakeReply(context, event))
      yield* openSelfTurn(context);
    yield* noteSelfTurnUpdate(context, event);
    switch (event._tag) {
      case "ModeChanged":
        return;
      case "UsageUpdated": {
        context.turnUsage.observe(event);
        const usage = makeAcpContextUsageEvent({
          stamp: yield* stamp,
          provider: PROVIDER,
          threadId: context.threadId,
          turnId: context.activeTurnId,
          update: event,
          rawPayload: event.rawPayload,
        });
        if (usage) yield* emit(usage);
        return;
      }
      case "AvailableCommandsUpdated":
        yield* options.onAvailableCommands?.(event.availableCommands, context.cwd) ?? Effect.void;
        return;
      case "ConfigOptionsUpdated":
        yield* options.onConfigOptionsUpdated?.(event.configOptions) ?? Effect.void;
        return;
      case "ConnectionTerminated":
        context.stopped = true;
        context.disconnected = true;
        yield* stopContext(context).pipe(Effect.forkIn(ownerScope));
        return;
      case "AssistantItemStarted":
      case "AssistantItemCompleted":
        // agy's print of a waiting question: the question's card says it.
        if (event._tag === "AssistantItemStarted" && isAntigravityAskPrint(context.asks)) {
          context.askPrint = event.itemId;
          return;
        }
        if (event.itemId === context.askPrint) {
          if (event._tag === "AssistantItemCompleted") context.askPrint = undefined;
          return;
        }
        yield* emit(
          makeAcpAssistantItemEvent({
            stamp: yield* stamp,
            provider: PROVIDER,
            threadId: context.threadId,
            turnId: context.activeTurnId,
            itemId: event.itemId,
            lifecycle: event._tag === "AssistantItemStarted" ? "item.started" : "item.completed",
          }),
        );
        return;
      case "ThoughtDelta":
      case "ContentDelta":
        if (event._tag === "ContentDelta" && isAntigravityAskPrint(context.asks)) return;
        yield* emit(
          makeAcpContentDeltaEvent({
            stamp: yield* stamp,
            provider: PROVIDER,
            threadId: context.threadId,
            turnId: context.activeTurnId,
            ...(event._tag === "ContentDelta" && event.itemId ? { itemId: event.itemId } : {}),
            ...(event._tag === "ThoughtDelta" ? { streamKind: "reasoning_text" } : {}),
            text: event.text,
            rawPayload: sanitizeAntigravityToolPayload(event.rawPayload),
          }),
        );
        return;
      case "PlanUpdated":
        yield* emit(
          makeAcpPlanUpdatedEvent({
            stamp: yield* stamp,
            provider: PROVIDER,
            threadId: context.threadId,
            turnId: context.activeTurnId,
            payload: event.payload,
            source: "acp.jsonrpc",
            method: "session/update",
            rawPayload: sanitizeAntigravityToolPayload(event.rawPayload),
          }),
        );
        return;
      case "ToolCallUpdated": {
        // A command that outlived its turn ended: agy goes on with a reply of its own.
        let wakes = false;
        yield* context.commandLock.withPermit(
          Effect.gen(function* () {
            // Only a person's prompt waits on its asks; a crew's and agy's own reply never do.
            if (!context.profiled && context.selfTurn === undefined && context.activeTurnId)
              noteAntigravityAsk(context.asks, event.toolCall);
            const toolCall = normalizeAntigravityToolCall(event.toolCall);
            const tracked = context.subagents.get(toolCall.toolCallId);
            if (tracked === "finished") return;
            const kind = classifyAntigravitySubagentToolCall(toolCall, event.rawPayload);
            const isMcp = tracked === "mcp" || kind === "mcp";
            if (isMcp) context.subagents.set(toolCall.toolCallId, "mcp");
            const subagent = tracked === "mcp" ? undefined : tracked;
            if (!isMcp && (subagent || kind === "subagent")) {
              const turnId = subagent?.turnId ?? context.activeTurnId;
              const linkage = subagentLinkage(toolCall.toolCallId);
              // Replay starts claim completion before the result says whether the call failed.
              if (
                context.activeTurnId === undefined &&
                isAntigravitySubagentReplayStart(event.rawPayload)
              ) {
                context.subagents.set(toolCall.toolCallId, { turnId, status: undefined });
                return;
              }
              if (toolCall.status === "failed") {
                const summary = antigravitySubagentOutput(toolCall);
                yield* emit({
                  type: "task.completed",
                  ...(yield* stamp),
                  provider: PROVIDER,
                  threadId: context.threadId,
                  turnId,
                  payload: {
                    ...linkage,
                    status: toolCall.status,
                    ...(summary ? { summary } : {}),
                  },
                });
                context.subagents.set(toolCall.toolCallId, "finished");
              } else if (context.activeTurnId === undefined && toolCall.status === "completed") {
                yield* emit({
                  type: "task.updated",
                  ...(yield* stamp),
                  provider: PROVIDER,
                  threadId: context.threadId,
                  turnId,
                  payload: {
                    ...linkage,
                    status: "idle",
                    description: "Individual agent status is unavailable for this earlier batch.",
                    timelineBypass: true,
                  },
                });
                context.subagents.set(toolCall.toolCallId, "finished");
              } else {
                // start_subagent returns after launching a batch. Its output is
                // the launch description, not a child result or completion.
                const status = toolCall.status === "pending" ? "pending" : "running";
                const description =
                  antigravitySubagentOutput(toolCall) ?? subagent?.description ?? linkage.title;
                if (subagent?.status !== status || subagent?.description !== description) {
                  yield* emit({
                    type: "task.progress",
                    ...(yield* stamp),
                    provider: PROVIDER,
                    threadId: context.threadId,
                    turnId,
                    payload: { ...linkage, description, summary: description, status },
                  });
                }
                context.subagents.set(toolCall.toolCallId, { turnId, status, description });
              }
              return;
            }
            const existing = context.commands.get(toolCall.toolCallId);
            yield* emit(
              makeAcpToolCallEvent({
                stamp: yield* stamp,
                provider: PROVIDER,
                threadId: context.threadId,
                turnId: existing?.turnId ?? context.activeTurnId,
                toolCall,
                rawPayload: sanitizeAntigravityToolPayload(event.rawPayload),
              }),
            );
            if (isAntigravityOpenCommand(toolCall)) {
              context.commands.set(toolCall.toolCallId, {
                toolCall,
                turnId: existing?.turnId ?? context.activeTurnId,
                promoted: existing?.promoted ?? false,
              });
            } else if (toolCall.status === "completed" || toolCall.status === "failed") {
              context.commands.delete(toolCall.toolCallId);
              if (existing?.promoted) {
                yield* emit({
                  type: "task.completed",
                  ...(yield* stamp),
                  provider: PROVIDER,
                  threadId: context.threadId,
                  turnId: existing.turnId,
                  payload: {
                    taskId: RuntimeTaskId.make(toolCall.toolCallId),
                    taskType: "local_bash",
                    toolUseId: toolCall.toolCallId,
                    status: toolCall.status === "failed" ? "failed" : "completed",
                  },
                });
                context.owedResults += 1;
                if (context.activeTurnId === undefined) wakes = true;
                else context.wakeAfterTurn = true;
              }
            }
          }),
        );
        if (wakes) yield* awaitWake(context);
        return;
      }
    }
  });

  const startSession: Adapter["startSession"] = (input) =>
    withThreadLock(
      input.threadId,
      Effect.gen(function* () {
        if (!settings.enabled) {
          return yield* new ProviderAdapterValidationError({
            provider: PROVIDER,
            operation: "startSession",
            issue: "Enable Antigravity in provider settings before starting a thread.",
          });
        }
        if (
          (input.provider !== undefined && input.provider !== PROVIDER) ||
          (input.providerInstanceId !== undefined &&
            input.providerInstanceId !== options.instanceId) ||
          (input.modelSelection !== undefined &&
            input.modelSelection.instanceId !== options.instanceId)
        ) {
          return yield* new ProviderAdapterValidationError({
            provider: PROVIDER,
            operation: "startSession",
            issue: "The Antigravity provider instance does not match the requested session.",
          });
        }
        if (!input.cwd?.trim()) {
          return yield* new ProviderAdapterValidationError({
            provider: PROVIDER,
            operation: "startSession",
            issue: "The session requires a workspace directory.",
          });
        }
        const cursor = decodeResumeCursor(input.resumeCursor);
        if (input.resumeCursor !== undefined && Option.isNone(cursor)) {
          return yield* new ProviderAdapterValidationError({
            provider: PROVIDER,
            operation: "startSession",
            issue: "The saved Antigravity session is invalid. Start a new thread.",
          });
        }
        const previous = sessions.get(input.threadId);
        if (previous) yield* stopContext(previous);
        const cwd = path.resolve(input.cwd);
        const sessionScope = yield* Scope.make("sequential");
        let transferred = false;
        let context: SessionContext | undefined;
        yield* Effect.addFinalizer(() => {
          if (transferred) return Effect.void;
          sessions.delete(input.threadId);
          return Scope.close(sessionScope, Exit.void);
        });
        const threadRef = { threadId: input.threadId, instanceId: options.instanceId, cwd };
        // A crewmate's thread: its tools served for this session, its gate in the person's place.
        const profileSetup = yield* acpThreadSetup(threadPolicies, threadRef).pipe(
          Effect.provideService(Scope.Scope, sessionScope),
        );
        const mcpServers = yield* acpThreadToolServers(
          profileSetup,
          threadPolicies,
          threadRef,
        ).pipe(Effect.provideService(Scope.Scope, sessionScope));
        // A crewmate asks before every call, whatever mode its thread names.
        const runtimeMode = profiledRuntimeMode(profileSetup !== undefined, input.runtimeMode);
        // A read-only crewmate's agy works in a folder of its own, also its temporary folder: agy
        // reads only those without asking (`buildAntigravityAcpSpawnInput`), so every read of the
        // code, the crew's home or anything else reaches the gate.
        const ownFolder = profileSetup?.readOnly
          ? yield* Effect.gen(function* () {
              const directory = profiledThreadDirectory(
                serverConfig.stateDir,
                PROVIDER,
                input.threadId,
              );
              yield* fileSystem.makeDirectory(directory, { recursive: true });
              return directory;
            }).pipe(
              Effect.mapError(
                (cause) =>
                  new ProviderAdapterRequestError({
                    provider: PROVIDER,
                    method: "session/start",
                    detail: "Could not make a read-only crewmate's Antigravity folder.",
                    cause,
                  }),
              ),
            )
          : undefined;
        const startModel = (yield* acpTurnProfile(
          threadPolicies,
          threadRef,
          input.modelSelection,
          undefined,
        )).modelSelection?.model;

        return yield* Effect.gen(function* () {
          // The attachments dir grant lets the agent read path-only uploads
          // at the paths ProviderService injects into the turn text. It is
          // a leaf directory holding only uploads.
          const runtime = yield* options.makeRuntime({
            cwd: ownFolder ?? cwd,
            ...(ownFolder === undefined ? {} : { temporaryDirectory: ownFolder }),
            runtimeMode,
            clientInfo: { name: "t3-code", version: "0.0.0" },
            clientFileSystem: true,
            additionalDirectories: [serverConfig.attachmentsDir],
            ...(Option.isSome(cursor) ? { resumeSessionId: cursor.value.sessionId } : {}),
            // No `apps/server/src/mcp/**` here (deleted zone) — the in-app
            // preview-browser MCP server it would wire in does not exist
            // in this fork; the thread's own tools (a crewmate's, or the Mate's for a
            // person's thread) are the one server.
            mcpServers,
            ...makeNativeLoggers({
              nativeEventLogger: options.nativeEventLogger,
              provider: PROVIDER,
              threadId: input.threadId,
            }),
          });
          // Workspace file access requested through the client fs
          // capability. The agent gates each write behind
          // `session/request_permission`; a read asks nothing, so a profiled
          // thread's read is put to its gate here, past path containment.
          const allowedRoots = [cwd, serverConfig.attachmentsDir];
          yield* runtime.handleReadTextFile((request) =>
            Effect.gen(function* () {
              const refusal = profileSetup
                ? yield* profileSetup.refuseRead(request.path)
                : undefined;
              if (refusal !== undefined) {
                return yield* EffectAcpErrors.AcpRequestError.invalidParams(refusal);
              }
              return yield* readClientTextFile({ fileSystem, path, cwd, allowedRoots, request });
            }),
          );
          yield* runtime.handleWriteTextFile((request) =>
            writeClientTextFile({ fileSystem, path, cwd, allowedRoots, request }),
          );
          yield* runtime.handleRequestPermission((request) =>
            profileSetup
              ? profileSetup.decidePermission(request)
              : context
                ? handlePermission(context, request).pipe(
                    Effect.mapError((cause) =>
                      EffectAcpErrors.AcpRequestError.internalError(
                        "Could not process an Antigravity permission request.",
                        undefined,
                        { cause },
                      ),
                    ),
                  )
                : Effect.succeed({
                    outcome: { outcome: "cancelled" },
                  } satisfies NativePermissionResponse),
          );
          const started = yield* runtime.start();
          const model = yield* applyAntigravityAcpModelSelection({
            runtime,
            model: startModel,
            defaultModel: yield* options.defaultModel ?? Effect.undefined,
            mapError: (cause) => cause,
          });
          yield* runtime.setMode(antigravityPermissionMode(runtimeMode));
          yield* options.onSessionStarted?.(started, cwd) ?? Effect.void;
          const createdAt = yield* nowIso;
          const session: ProviderSession = {
            provider: PROVIDER,
            providerInstanceId: options.instanceId,
            threadId: input.threadId,
            cwd,
            status: "ready",
            runtimeMode,
            ...(model ? { model } : {}),
            resumeCursor: { schemaVersion: 1, sessionId: started.sessionId },
            createdAt,
            updatedAt: createdAt,
          };
          context = {
            threadId: input.threadId,
            cwd,
            nativeSessionId: started.sessionId,
            scope: sessionScope,
            runtime,
            promptLock: yield* Semaphore.make(1),
            stopLock: yield* Semaphore.make(1),
            commandLock: yield* Semaphore.make(1),
            approvals: new Map(),
            questions: new Map(),
            profiled: profileSetup !== undefined,
            asks: new Map(),
            askPrint: undefined,
            commands: new Map(),
            subagents: new Map(),
            turns: [],
            turnUsage: makeAcpTurnUsage(),
            session,
            activeTurnId: undefined,
            selfTurn: undefined,
            pendingWake: undefined,
            wakeAfterTurn: false,
            owedResults: 0,
            promptFiber: undefined,
            generation: 0,
            stopped: false,
            closed: false,
            disconnected: false,
          };
          const running = context;
          sessions.set(input.threadId, running);
          yield* Stream.runForEach(runtime.getEvents(), (event) =>
            handleEvent(running, event),
          ).pipe(
            Effect.catchCause(() =>
              Effect.logError("Could not process an Antigravity runtime event."),
            ),
            Effect.forkIn(sessionScope),
          );
          yield* emit({
            type: "session.started",
            ...(yield* stamp),
            provider: PROVIDER,
            threadId: input.threadId,
            payload: { resume: started.initializeResult },
          });
          yield* emit({
            type: "session.state.changed",
            ...(yield* stamp),
            provider: PROVIDER,
            threadId: input.threadId,
            payload: { state: "ready", reason: "Antigravity ACP session ready" },
          });
          yield* emit({
            type: "thread.started",
            ...(yield* stamp),
            provider: PROVIDER,
            threadId: input.threadId,
            payload: { providerThreadId: started.sessionId },
          });
          yield* runtime.drainEvents;
          if (running.stopped) {
            return yield* new ProviderAdapterSessionClosedError({
              provider: PROVIDER,
              threadId: input.threadId,
            });
          }
          transferred = true;
          return session;
        }).pipe(
          Effect.provideService(Scope.Scope, sessionScope),
          Effect.tapError((cause) =>
            isAntigravitySignInRequiredError(cause)
              ? (options.onAuthRequired ?? Effect.void)
              : Effect.void,
          ),
          Effect.mapError((cause) =>
            isAcpError(cause)
              ? mapAntigravityError(input.threadId, "session/start", cause)
              : new ProviderAdapterRequestError({
                  provider: PROVIDER,
                  method: "session/start",
                  detail: "Could not start Antigravity. Check the provider setup status.",
                  cause,
                }),
          ),
        );
      }).pipe(Effect.scoped),
    );

  const promoteBackgroundCommands = (context: SessionContext) =>
    context.commandLock.withPermit(
      Effect.gen(function* () {
        for (const [id, command] of context.commands) {
          if (command.promoted) continue;
          yield* emit({
            type: "task.started",
            ...(yield* stamp),
            provider: PROVIDER,
            threadId: context.threadId,
            turnId: command.turnId,
            payload: {
              taskId: RuntimeTaskId.make(id),
              taskType: "local_bash",
              toolUseId: id,
              description:
                command.toolCall.command ?? command.toolCall.title ?? "Antigravity command",
            },
          });
          context.commands.set(id, { ...command, promoted: true });
        }
      }),
    );

  /**
   * The agent took every result its finished background work had, in the turn that just ended:
   * nothing is owed a turn of its own.
   */
  const catchUp = (context: SessionContext) =>
    Effect.gen(function* () {
      if (context.owedResults === 0) return;
      context.owedResults = 0;
      yield* emit({
        type: "session.state.changed",
        ...(yield* stamp),
        provider: PROVIDER,
        threadId: context.threadId,
        payload: { state: "ready" },
        raw: { source: "acp.jsonrpc", method: "agy/caught-up", payload: {} },
      });
    });

  /**
   * A turn ended after a command that outlived an earlier turn ended in it: agy may answer that
   * result by itself now, so its words are let through for a while.
   */
  const awaitWakeAfterTurn = (context: SessionContext, completed: boolean) =>
    Effect.suspend(() => {
      const owed = context.wakeAfterTurn;
      context.wakeAfterTurn = false;
      return owed && completed ? awaitWake(context) : Effect.void;
    });

  /** Ends the turn of a reply agy started by itself; the caller holds the prompt lock. */
  const settleSelfTurn = (
    context: SessionContext,
    self: SelfTurn,
    state: "completed" | "cancelled",
  ) =>
    Effect.gen(function* () {
      if (context.selfTurn !== self) return;
      context.selfTurn = undefined;
      // A command the reply left running is background work, as at a prompt's end.
      yield* promoteBackgroundCommands(context);
      yield* finishSubagents(context, state === "cancelled" ? "cancelled" : "idle");
      context.activeTurnId = undefined;
      context.session = {
        ...context.session,
        status: "ready",
        activeTurnId: undefined,
        updatedAt: yield* nowIso,
      };
      yield* catchUp(context);
      const stopReason = state === "cancelled" ? "cancelled" : "end_turn";
      yield* emit({
        type: "turn.completed",
        ...(yield* stamp),
        provider: PROVIDER,
        threadId: context.threadId,
        turnId: self.turnId,
        payload: { state, stopReason, ...acpTerminalReason(stopReason) },
      });
      yield* awaitWakeAfterTurn(context, state === "completed");
    }).pipe(Effect.uninterruptible);

  /**
   * The reply's last words reach its turn first, and the drain shuts them out again. A timer's
   * end gives way to an update that came during the drain: the reply went on.
   */
  const endSelfTurn = (
    context: SessionContext,
    self: SelfTurn,
    state: "completed" | "cancelled",
    clock?: number,
  ) =>
    Effect.gen(function* () {
      if (context.selfTurn !== self) return;
      yield* context.runtime.drainEvents;
      if (clock !== undefined && self.clock !== clock) {
        if (context.selfTurn === self) yield* context.runtime.openAssistantUpdates;
        return;
      }
      yield* context.promptLock.withPermit(settleSelfTurn(context, self, state));
    });

  const armSelfTurnEnd = (context: SessionContext, self: SelfTurn): Effect.Effect<void> =>
    Effect.suspend(() => {
      self.clock += 1;
      const clock = self.clock;
      return Effect.sleep(self.replyOpen ? SELF_TURN_QUIET_LIMIT : SELF_TURN_SETTLE).pipe(
        Effect.andThen(
          Effect.gen(function* () {
            if (context.selfTurn !== self || self.clock !== clock) return;
            // A question waits for the person; a call still running is the reply going on
            // until the reply has been silent for the quiet limit. Then a command it left
            // running (a dev server, a watcher) is background work, as at a prompt's end.
            const quiet = (yield* Clock.currentTimeMillis) - self.lastReplyAt;
            const calls = self.running.size > 0 && quiet < Duration.toMillis(SELF_TURN_QUIET_LIMIT);
            if (calls || context.approvals.size > 0 || context.questions.size > 0)
              return yield* armSelfTurnEnd(context, self);
            yield* endSelfTurn(context, self, "completed", clock).pipe(Effect.ignore);
          }),
        ),
        Effect.forkIn(context.scope),
        Effect.asVoid,
      );
    });

  /** An update of a reply agy runs by itself: it goes on, or its usage says it ended. */
  const noteSelfTurnUpdate = (
    context: SessionContext,
    event: AcpSessionRuntime.AcpSessionRuntimeEvent,
  ) =>
    Effect.gen(function* () {
      const self = context.selfTurn;
      if (self === undefined) return;
      switch (event._tag) {
        case "UsageUpdated":
          self.replyOpen = false;
          break;
        case "ToolCallUpdated": {
          const id = event.toolCall.toolCallId;
          const status = event.toolCall.status;
          // A command still running from an earlier turn is background work, not this reply.
          if (context.commands.get(id)?.promoted === true) return;
          if (status === "completed" || status === "failed") self.running.delete(id);
          // A running call's progress, or an update that says nothing of its state, is not the
          // reply going on.
          else if (status === undefined || self.running.has(id)) return;
          else self.running.add(id);
          self.replyOpen = true;
          break;
        }
        case "ContentDelta":
        case "ThoughtDelta":
        case "PlanUpdated":
          self.replyOpen = true;
          break;
        default:
          return;
      }
      self.lastReplyAt = yield* Clock.currentTimeMillis;
      yield* armSelfTurnEnd(context, self);
    });

  /**
   * A command that outlived its turn ended, and agy replies by itself: its words are let through
   * now, and its first update opens the reply's turn. No reply in the quiet limit, no turn. Never
   * waits on the prompt lock (the event consumer runs it, and a cancel under that lock waits for
   * the consumer's drain): checked and set with no step between, and a send clears it first.
   */
  const awaitWake = (context: SessionContext) =>
    Effect.gen(function* () {
      if (
        context.stopped ||
        context.activeTurnId !== undefined ||
        context.promptFiber !== undefined ||
        context.pendingWake !== undefined
      )
        return;
      const wake = {};
      context.pendingWake = wake;
      yield* context.runtime.openAssistantUpdates;
      yield* Effect.sleep(SELF_TURN_QUIET_LIMIT).pipe(
        Effect.andThen(
          Effect.suspend(() => {
            if (context.pendingWake !== wake) return Effect.void;
            context.pendingWake = undefined;
            // With no prompt open the drain shuts the words out again, as after any turn.
            return context.activeTurnId === undefined ? context.runtime.drainEvents : Effect.void;
          }),
        ),
        Effect.forkIn(context.scope),
      );
    });

  /**
   * The start of the reply agy owes: its words, its plan, or a call it starts. A late repeat of a
   * call's end is not one.
   */
  const isWakeReply = (
    context: SessionContext,
    event: AcpSessionRuntime.AcpSessionRuntimeEvent,
  ) => {
    switch (event._tag) {
      case "AssistantItemStarted":
      case "ContentDelta":
      case "ThoughtDelta":
      case "PlanUpdated":
        return true;
      case "ToolCallUpdated":
        return (
          !context.commands.has(event.toolCall.toolCallId) &&
          (event.toolCall.status === "pending" || event.toolCall.status === "inProgress")
        );
      default:
        return false;
    }
  };

  /**
   * The reply agy owes started: it gets a turn of its own. Run by the event consumer, so it never
   * waits on the prompt lock: everything it needs is made first, then the turn is checked and set
   * with no step between.
   */
  const openSelfTurn = (context: SessionContext) =>
    Effect.gen(function* () {
      const turnId = TurnId.make(yield* randomId);
      const updatedAt = yield* nowIso;
      const at = yield* Clock.currentTimeMillis;
      const started = yield* stamp;
      if (context.pendingWake === undefined) return;
      context.pendingWake = undefined;
      if (
        context.stopped ||
        context.activeTurnId !== undefined ||
        context.promptFiber !== undefined
      )
        return;
      const self: SelfTurn = {
        turnId,
        replyOpen: true,
        running: new Set(),
        lastReplyAt: at,
        clock: 0,
      };
      context.selfTurn = self;
      context.activeTurnId = turnId;
      context.session = { ...context.session, status: "running", activeTurnId: turnId, updatedAt };
      yield* emit({
        type: "turn.started",
        ...started,
        provider: PROVIDER,
        threadId: context.threadId,
        turnId,
        payload: context.session.model ? { model: context.session.model } : {},
        // Told from the turn of a send the engine has in flight by this mark alone.
        raw: { source: "acp.jsonrpc", method: "agy/self-turn-start", payload: {} },
      });
      yield* armSelfTurnEnd(context, self);
    });

  /** The send's turn is still running and still this send's: no Stop, steer or exit came since. */
  const isCurrentTurn = (context: SessionContext, turn: TurnIntent) =>
    !turn.settled && !context.stopped && context.generation === turn.generation;

  /**
   * Sends a prompt of the active turn and returns once agy has it; the caller holds the prompt
   * lock. The asks start empty: they are the ones this prompt leaves waiting.
   */
  const dispatchPrompt = (
    context: SessionContext,
    prompt: Parameters<Runtime["prompt"]>[0]["prompt"],
  ) =>
    Effect.gen(function* () {
      context.asks.clear();
      context.askPrint = undefined;
      const dispatched = yield* Deferred.make<void>();
      const fiber = yield* context.runtime
        .prompt({ prompt }, { dispatched })
        .pipe(Effect.forkIn(context.scope));
      context.promptFiber = fiber;
      // Fiber.join can skip a scope-close waiter when the child is interrupted.
      // Unwrap the Exit after Fiber.await returns.
      yield* Effect.raceFirst(
        Deferred.await(dispatched),
        Fiber.await(fiber).pipe(
          Effect.flatMap((exit) => exit),
          Effect.asVoid,
        ),
      );
      return fiber;
    });

  /**
   * Raises the questions agy's prompt left waiting, as a native question is raised, and waits
   * for the person: the text agy takes as their answer, or none once the question is called off
   * (a Stop, a send that takes the turn over, the session's end).
   */
  const askPerson = (
    context: SessionContext,
    turn: TurnIntent,
    questions: ReadonlyArray<UserInputQuestion>,
  ) =>
    Effect.gen(function* () {
      const requestId = ApprovalRequestId.make(yield* randomId);
      const runtimeRequestId = RuntimeRequestId.make(requestId);
      const response = yield* Deferred.make<
        { readonly answers: ProviderUserInputAnswers; readonly text: string } | undefined
      >();
      // Under the prompt lock, where a Stop or a steering send calls every question off.
      const asked = yield* context.promptLock.withPermit(
        Effect.sync(() => {
          if (!isCurrentTurn(context, turn)) return false;
          context.questions.set(requestId, { _tag: "ask", questions, response });
          return true;
        }),
      );
      if (!asked) return undefined;
      return yield* Effect.gen(function* () {
        yield* emit({
          type: "user-input.requested",
          ...(yield* stamp),
          provider: PROVIDER,
          threadId: context.threadId,
          turnId: turn.turnId,
          requestId: runtimeRequestId,
          payload: { questions },
        });
        const answer = yield* Deferred.await(response);
        yield* emit({
          type: "user-input.resolved",
          ...(yield* stamp),
          provider: PROVIDER,
          threadId: context.threadId,
          turnId: turn.turnId,
          requestId: runtimeRequestId,
          payload: { answers: answer?.answers ?? {} },
        });
        return answer?.text;
      }).pipe(Effect.ensuring(Effect.sync(() => context.questions.delete(requestId))));
    });

  const sendTurn: Adapter["sendTurn"] = Effect.fn("AntigravityAdapter.sendTurn")(function* (input) {
    const context = yield* requireSession(input.threadId);
    if (input.modelSelection && input.modelSelection.instanceId !== options.instanceId) {
      return yield* new ProviderAdapterValidationError({
        provider: PROVIDER,
        operation: "sendTurn",
        issue: "The selected model belongs to another provider instance.",
      });
    }
    const prompt = yield* buildAntigravityPrompt({
      input: input.input,
      attachments: input.attachments,
      attachmentsDir: serverConfig.attachmentsDir,
    }).pipe(
      Effect.provideService(FileSystem.FileSystem, fileSystem),
      Effect.provideService(Path.Path, path),
      Effect.mapError((cause) => mapAntigravityError(input.threadId, "session/prompt", cause)),
    );
    let intent: TurnIntent | undefined;
    // This send's failure ended its turn — the one it opened or the one it
    // steered: finished failed here, or by its session's exit.
    let endedTurn = false;
    // The caller holds promptLock while it changes or settles the active turn.
    const finishTurn = (turn: TurnIntent, payload: TurnCompletedPayload) =>
      Effect.gen(function* () {
        if (turn.settled || context.stopped || context.generation !== turn.generation) return;
        turn.settled = true;
        yield* promoteBackgroundCommands(context);
        yield* finishSubagents(
          context,
          payload.state === "cancelled"
            ? "cancelled"
            : payload.state === "failed"
              ? "failed"
              : "idle",
          payload.errorMessage,
        );
        context.activeTurnId = undefined;
        context.promptFiber = undefined;
        context.session = {
          ...context.session,
          status: payload.state === "failed" ? "error" : "ready",
          activeTurnId: undefined,
          updatedAt: yield* nowIso,
          ...(payload.errorMessage
            ? { lastError: payload.errorMessage }
            : { lastError: undefined }),
        };
        yield* catchUp(context);
        if (isCompactTurn(input) && payload.state === "completed") {
          yield* emit({
            type: "thread.state.changed",
            ...(yield* stamp),
            provider: PROVIDER,
            threadId: input.threadId,
            turnId: turn.turnId,
            payload: { state: "compacted" },
          });
        }
        yield* emit({
          type: "turn.completed",
          ...(yield* stamp),
          provider: PROVIDER,
          threadId: input.threadId,
          turnId: turn.turnId,
          payload,
        });
        yield* awaitWakeAfterTurn(context, payload.state === "completed");
      }).pipe(Effect.uninterruptible);

    return yield* Effect.gen(function* () {
      // A reply agy started by itself that waits on the person's approval goes on once they answer:
      // the message waits for that answer rather than end the reply under it. A question its
      // `ask_question` call asks is answered by this message's text.
      if (context.selfTurn) {
        const answers: Array<Effect.Effect<unknown>> = [
          ...[...context.approvals.values()].map((pending) => Deferred.await(pending.response)),
          ...[...context.questions.values()].flatMap((pending) =>
            pending._tag === "permission" ? [Deferred.await(pending.response)] : [],
          ),
        ];
        yield* Effect.all(answers, { discard: true });
      }
      // A message ends the reply agy started by itself; what it already said lands in that turn.
      if (context.selfTurn) yield* endSelfTurn(context, context.selfTurn, "completed");
      const launch = yield* context.promptLock.withPermit(
        Effect.gen(function* () {
          yield* requireSession(input.threadId);
          // One opened since: this send takes over, never steering into the agent's own turn,
          // and a reply still owed goes into it.
          if (context.selfTurn) yield* settleSelfTurn(context, context.selfTurn, "completed");
          context.pendingWake = undefined;
          const turnProfile = yield* acpTurnProfile(
            threadPolicies,
            { threadId: input.threadId, instanceId: options.instanceId },
            input.modelSelection,
            undefined,
          );
          const requestedModel = turnProfile.modelSelection?.model ?? context.session.model;
          const persona = turnProfile.profiled ? undefined : yield* readPersona;
          const configOptions = yield* context.runtime.getConfigOptions;
          const model = resolveAntigravityModel({
            configOptions,
            model: requestedModel,
            defaultModel: yield* options.defaultModel ?? Effect.undefined,
          });
          const availableModels = antigravityModelOptions(configOptions);
          if (model && !availableModels.some((option) => option.value === model)) {
            return yield* EffectAcpErrors.AcpRequestError.invalidParams(
              `Antigravity model '${model}' is unavailable for this Google account. Select an available model.`,
            );
          }
          const turnId = context.activeTurnId ?? TurnId.make(yield* randomId);
          const steering = context.activeTurnId !== undefined;
          const turn: TurnIntent = { turnId, generation: ++context.generation, settled: false };
          intent = turn;
          context.activeTurnId = turnId;
          if (!steering) {
            yield* emit({
              type: "turn.started",
              ...(yield* stamp),
              provider: PROVIDER,
              threadId: input.threadId,
              turnId,
              payload: model ? { model } : {},
            });
          }
          if (context.promptFiber) {
            yield* cancelRequests(context);
            yield* context.runtime.cancel;
            yield* Fiber.await(context.promptFiber);
            yield* finishSubagents(context, "cancelled");
          }
          yield* applyAntigravityAcpModelSelection({
            runtime: context.runtime,
            model,
            mapError: (cause) => cause,
          });
          yield* context.runtime.setMode(antigravityPermissionMode(context.session.runtimeMode));
          context.session = {
            ...context.session,
            status: "running",
            activeTurnId: turnId,
            ...(model ? { model } : {}),
            updatedAt: yield* nowIso,
          };
          const fiber = yield* dispatchPrompt(
            context,
            antigravityTurnPrompt(input, prompt, [
              [
                buildRuntimeInstructions({
                  harness: "Antigravity",
                  model,
                  person: !turnProfile.profiled,
                }),
                persona,
              ]
                .filter(Boolean)
                .join("\n"),
              ...(turnProfile.instructions ? [turnProfile.instructions] : []),
            ]),
          );
          return { turn, fiber };
        }),
      );
      const closed = () =>
        new ProviderAdapterSessionClosedError({ provider: PROVIDER, threadId: input.threadId });
      let fiber = launch.fiber;
      let stopReason: EffectAcpSchema.PromptResponse["stopReason"];
      // A prompt agy ends with a question waiting does not end the turn: the person's answer is
      // its next prompt, and the turn ends with the first prompt that leaves none waiting.
      while (true) {
        const result = yield* Fiber.await(fiber).pipe(Effect.flatMap((exit) => exit));
        yield* context.runtime.drainEvents;
        if (context.stopped) return yield* closed();
        const record = context.turns.find((turn) => turn.id === launch.turn.turnId);
        if (record) record.items.push(result);
        else context.turns.push({ id: launch.turn.turnId, items: [result] });
        context.turnUsage.prompt(launch.turn.turnId, result.usage);
        stopReason = result.stopReason;
        const questions =
          stopReason === "cancelled" ? undefined : antigravityWaitingQuestions(context.asks);
        if (questions === undefined) break;
        const answer = yield* askPerson(context, launch.turn, questions);
        if (context.stopped) return yield* closed();
        if (answer === undefined) {
          stopReason = "cancelled";
          break;
        }
        const next = yield* context.promptLock.withPermit(
          Effect.suspend(() =>
            isCurrentTurn(context, launch.turn)
              ? dispatchPrompt(context, [{ type: "text", text: answer }])
              : Effect.undefined,
          ),
        );
        // Taken over by a send that steered into the turn: that send ends it.
        if (next === undefined) break;
        fiber = next;
      }
      yield* context.promptLock.withPermit(
        finishTurn(launch.turn, {
          state: stopReason === "cancelled" ? "cancelled" : "completed",
          stopReason,
          ...acpTerminalReason(stopReason),
        }),
      );
      return {
        threadId: input.threadId,
        turnId: launch.turn.turnId,
        resumeCursor: context.session.resumeCursor,
      };
    }).pipe(
      Effect.tapError((cause) =>
        isAntigravitySignInRequiredError(cause)
          ? (options.onAuthRequired ?? Effect.void)
          : Effect.void,
      ),
      Effect.mapError((cause) =>
        isAcpError(cause) ? mapAntigravityError(input.threadId, "session/prompt", cause) : cause,
      ),
      Effect.tapError((cause) =>
        Effect.suspend(() => {
          const turn = intent;
          return turn
            ? context.promptLock.withPermit(
                Effect.gen(function* () {
                  const wasSettled = turn.settled;
                  yield* finishTurn(turn, {
                    state: "failed",
                    // The person reads the error's own words, never its prefix.
                    errorMessage:
                      "detail" in cause && typeof cause.detail === "string"
                        ? cause.detail
                        : cause.message,
                    // Its process died under the prompt: the turn broke off.
                    ...(cause._tag === "ProviderAdapterProcessError"
                      ? { terminalReason: "process_exit" }
                      : {}),
                  });
                  // Ended failed here, or by its session's exit (its connection gone).
                  endedTurn = (!wasSettled && turn.settled) || context.disconnected;
                }),
              )
            : Effect.void;
        }),
      ),
      // This send's failure ended its turn: its failure is that turn's.
      Effect.mapError((cause) =>
        endedTurn && intent
          ? new ProviderAdapterTurnEndedError({
              provider: PROVIDER,
              threadId: input.threadId,
              turnId: intent.turnId,
              detail:
                "detail" in cause && typeof cause.detail === "string"
                  ? cause.detail
                  : cause.message,
              cause,
            })
          : cause,
      ),
      Effect.onInterrupt(() =>
        context.promptLock.withPermit(
          Effect.gen(function* () {
            const turn = intent;
            if (!turn || turn.settled || context.stopped || context.generation !== turn.generation)
              return;
            const promptFiber = context.promptFiber;
            yield* cancelRequests(context);
            yield* Effect.ignore(context.runtime.cancel);
            if (promptFiber) yield* Fiber.interrupt(promptFiber);
            yield* finishTurn(turn, { state: "cancelled", stopReason: "cancelled" });
          }),
        ),
      ),
    );
  });

  const interruptTurn: Adapter["interruptTurn"] = (threadId) =>
    Effect.gen(function* () {
      const context = yield* requireSession(threadId);
      // A command that outlived its turn keeps running in the agent, and
      // session/cancel only stops a prompt. The agent kills its background
      // commands when its session closes, so Stop with nothing else running
      // ends the session, as Claude's does. The next turn resumes it.
      let idleWithCommands = false;
      yield* context.promptLock
        .withPermit(
          Effect.gen(function* () {
            // Decided under the prompt lock so a turn cannot start in between.
            if (!context.promptFiber && [...context.commands.values()].some((c) => c.promoted)) {
              // The reply agy started by itself ends stopped with the session.
              if (context.selfTurn)
                yield* settleSelfTurn(context, context.selfTurn, "cancelled").pipe(Effect.ignore);
              context.stopped = true;
              idleWithCommands = true;
              return;
            }
            yield* cancelRequests(context);
            yield* context.runtime.cancel;
          }),
        )
        .pipe(
          Effect.mapError((cause) => mapAntigravityError(threadId, "session/cancel", cause)),
          // Once marked stopped the session must close, even if this call is
          // interrupted, or it is left unreachable with its commands running.
          Effect.ensuring(
            Effect.suspend(() =>
              idleWithCommands
                ? withThreadLock(threadId, stopContext(context)).pipe(Effect.ignore)
                : Effect.void,
            ),
          ),
        );
      // session/cancel stopped the reply agy started by itself; no prompt response ends its turn.
      if (!idleWithCommands && context.selfTurn)
        yield* endSelfTurn(context, context.selfTurn, "cancelled");
    });

  const respondToRequest: Adapter["respondToRequest"] = (threadId, requestId, decision) =>
    Effect.gen(function* () {
      const context = yield* requireSession(threadId);
      const pending = context.approvals.get(requestId);
      if (!pending) {
        return yield* new ProviderAdapterRequestError({
          provider: PROVIDER,
          method: "session/request_permission",
          detail: "This approval request is no longer pending.",
        });
      }
      const optionId =
        decision === "cancel"
          ? undefined
          : selectAntigravityPermissionOptionId(pending.request, decision);
      if (decision !== "cancel" && optionId === undefined) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "respondToRequest",
          issue:
            "Antigravity did not offer this permission choice. Select one of the available choices.",
        });
      }
      yield* Deferred.succeed(pending.response, {
        decision,
        result: {
          outcome:
            optionId === undefined ? { outcome: "cancelled" } : { outcome: "selected", optionId },
        },
      });
    });

  const respondToUserInput: Adapter["respondToUserInput"] = (threadId, requestId, answers) =>
    Effect.gen(function* () {
      const context = yield* requireSession(threadId);
      const pending = context.questions.get(requestId);
      if (!pending) {
        return yield* new ProviderAdapterRequestError({
          provider: PROVIDER,
          method: "session/request_permission",
          detail: "This question is no longer pending.",
        });
      }
      if (pending._tag === "ask") {
        const text = antigravityAskAnswer(pending.questions, answers);
        if (text === undefined) {
          return yield* new ProviderAdapterValidationError({
            provider: PROVIDER,
            operation: "respondToUserInput",
            issue: "Answer each of Antigravity's questions before sending.",
          });
        }
        yield* Deferred.succeed(pending.response, { answers, text });
        return;
      }
      const result = makeAntigravityUserInputResponse(pending.request, answers);
      if (!result) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "respondToUserInput",
          issue:
            "Select one of Antigravity's offered answers. Custom answers are not supported for this question.",
        });
      }
      yield* Deferred.succeed(pending.response, { answers, result });
    });

  const stopSession: Adapter["stopSession"] = (threadId) =>
    withThreadLock(threadId, Effect.flatMap(requireSession(threadId), stopContext));
  const stopAll: Adapter["stopAll"] = () =>
    Effect.forEach([...sessions.values()], stopContext, { discard: true });
  yield* Effect.addFinalizer(() =>
    stopAll().pipe(
      Effect.catchCause((cause) =>
        Cause.hasInterrupts(cause)
          ? Effect.void
          : Effect.logError("Could not stop an Antigravity session."),
      ),
      Effect.ensuring(PubSub.shutdown(events)),
    ),
  );

  return {
    provider: PROVIDER,
    capabilities: {
      sessionModelSwitch: "in-session",
      // spi/acpThreadProfile.ts: context, crew tools over MCP, the gate on every ask, model. In
      // its default mode agy asks before every Zerops call, offering no "always" (measured, agy
      // 1.5.18).
      threadProfile: { tools: true, platformTools: true },
    },
    startSession,
    sendTurn,
    interruptTurn,
    respondToRequest,
    respondToUserInput,
    stopSession,
    stopAll,
    listSessions: () =>
      Effect.sync(() =>
        [...sessions.values()]
          .filter((context) => !context.stopped)
          .map((context) => ({ ...context.session })),
      ),
    hasSession: (threadId) =>
      Effect.sync(() => sessions.has(threadId) && !sessions.get(threadId)?.stopped),
    readThread: (threadId) =>
      Effect.map(requireSession(threadId), (context) => ({ threadId, turns: context.turns })),
    streamEvents: Stream.fromPubSub(events),
  } satisfies Adapter;
});
