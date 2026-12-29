/**
 * OpenCodeAdapter — OpenCode 2 as a provider adapter.
 *
 * Each thread runs one OpenCode session, on a server Mate starts for it (or
 * the configured one). Mate names each prompt's inbox id, so OpenCode's
 * receipts say which prompts are the turn's. A turn is the executions its
 * prompts start: it ends once no execution runs and OpenCode has delivered
 * every prompt the turn sent — a steer sent as one execution ends starts the
 * next, in the same turn. An execution OpenCode starts with no turn open (a
 * finished background job's result woke the session) is a turn of its own,
 * marked so the bridge tells it from a send's.
 *
 * @module OpenCodeAdapter
 */
import type {
  ExperimentalMcpAddInput,
  FormInfo,
  JobInfo,
  ModelInfo,
  OpenCodeClient,
  OpenCodeEvent,
  PermissionRule,
  SessionInboxItem,
  SessionInfo,
  SessionStructuredError,
} from "@opencode/client";
import {
  EventId,
  type OpenCodeSettings,
  ProviderDriverKind,
  ProviderInstanceId,
  type ProviderRuntimeEvent,
  type ProviderSession,
  RuntimeItemId,
  RuntimeRequestId,
  ThreadId,
  type ToolLifecycleItemType,
  TurnId,
  userInputResolution,
  userInputSuperseded,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import { getModelSelectionStringOptionValue } from "@t3tools/shared/model";
import {
  openCodeKeyProviderOfModel,
  openCodeKeyRefusedWords,
} from "@t3tools/shared/openCodeKeyProviders";
import {
  agentStoppedUnexpectedly,
  ATTACHED_FILE_UNREADABLE,
  ATTACHED_PICTURE_UNREADABLE,
} from "@t3tools/shared/threadStatus";

import { resolveAttachmentPath } from "../../attachmentStore.ts";
import { readAutomatedMateFile } from "../../automatedMateFile.ts";
import { ServerConfig } from "../../config.ts";
import { makeUnreadMessages, servingFileOf, type UnreadMessages } from "../../mateServing.ts";
import { makePersonaReader } from "../../personaInstructions.ts";
import { withoutPictureOriginals } from "../../providerPictures.ts";
import { THREAD_VARIABLE } from "../../providerThread.ts";
import { ServerSettingsService } from "../../serverSettings.ts";
import { mcpSessionId, openCodeMcpControl, type OpenCodeMcpClient } from "../../spi/mcpControl.ts";
import {
  type OpenCodeThreadSetup,
  openCodeThreadSetup,
  openCodeThreadToolsMcp,
  openCodeTurnProfile,
  readOpenCodeThreadPolicies,
} from "../../spi/openCodeThreadProfile.ts";
import { makeOpenCodeTurnUsage, openCodeContextUsage } from "../../spi/responseUsage.ts";
import { profiledRuntimeMode } from "../../spi/threadToolPolicy.ts";
import { isCompactTurn } from "../compactCommand.ts";
import {
  openCodeBackgroundResult,
  openCodeJobTask,
  openCodeRunIsTurn,
  openCodeStoppedWord,
} from "../opencodeJobs.ts";
import {
  ProviderAdapterProcessError,
  ProviderAdapterRequestError,
  ProviderAdapterSessionClosedError,
  ProviderAdapterSessionNotFoundError,
  ProviderAdapterTurnEndedError,
  ProviderAdapterValidationError,
} from "../Errors.ts";
import {
  buildOpenCodePermissionRules,
  loadOpenCodeCommands,
  OpenCodeRuntime,
  OpenCodeRuntimeError,
  loadOpenCodeModels,
  openCodeErrorTag,
  openCodeFileAttachments,
  openCodeFormQuestions,
  openCodeLocation,
  openCodeModelReadsImages,
  openCodePlanPaths,
  openCodeToolEnd,
  openCodeRuntimeErrorDetail,
  parseOpenCodeModelSlug,
  runOpenCodeSdk,
  toOpenCodeFiles,
  toOpenCodeFormAnswer,
  toOpenCodePermissionReply,
  OPENCODE_APPROVAL_OPTIONS,
  type OpenCodeServerConnection,
} from "../opencodeRuntime.ts";
import { buildRuntimeInstructions } from "../RuntimeInstructions.ts";
import type { OpenCodeAdapterShape } from "../Services/OpenCodeAdapter.ts";
import { type EventNdjsonLogger, makeEventNdjsonLogger } from "./EventNdjsonLogger.ts";

const PROVIDER = ProviderDriverKind.make("opencode");

/**
 * Version tag stamped into the OpenCode resume cursor. Bump if the cursor
 * shape changes so stale-shaped cursors written by older builds are ignored
 * rather than misread.
 */
const OPENCODE_RESUME_VERSION = 1 as const;

/** The session instruction entry Mate keeps: its runtime instructions, persona and profile. */
const MATE_INSTRUCTIONS_KEY = "mate";

/**
 * Decode a persisted resume cursor into the `ses_…` id. Anything that isn't a
 * current-version cursor with a non-empty id means "no resume" rather than an
 * error. Re-adopting the session id IS the resume mechanism.
 */
function parseOpenCodeResume(raw: unknown): { readonly sessionId: string } | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return undefined;
  }
  const record = raw as Record<string, unknown>;
  if (record.schemaVersion !== OPENCODE_RESUME_VERSION) {
    return undefined;
  }
  if (typeof record.sessionId !== "string" || record.sessionId.trim().length === 0) {
    return undefined;
  }
  return { sessionId: record.sessionId.trim() };
}

/** Whether two directories are one, symlinks resolved where they exist. */
function isSameOpenCodeDirectory(
  fileSystem: FileSystem.FileSystem,
  path: Path.Path,
  left: string,
  right: string,
): Effect.Effect<boolean> {
  const lexicalLeft = path.resolve(left);
  const lexicalRight = path.resolve(right);
  if (lexicalLeft === lexicalRight) {
    return Effect.succeed(true);
  }
  const canonicalize = (lexical: string) =>
    fileSystem.realPath(lexical).pipe(Effect.orElseSucceed(() => lexical));
  return Effect.zipWith(
    canonicalize(lexicalLeft),
    canonicalize(lexicalRight),
    (canonicalLeft, canonicalRight) => canonicalLeft === canonicalRight,
  );
}

type OpenCodeEventOf<T extends OpenCodeEvent["type"]> = Extract<OpenCodeEvent, { type: T }>;
type OpenCodePermissionAsked = OpenCodeEventOf<"permission.asked">["data"];
type McpAddConfig = ExperimentalMcpAddInput["config"];

/** What ended a turn's run, said on the turn. */
interface OpenCodeFailure {
  readonly message: string;
  readonly usageLimited: boolean;
}

/** One turn: the prompts it sent and the executions they started. */
interface OpenCodeTurn {
  readonly turnId: TurnId;
  /** The turn's prompts OpenCode has not delivered yet, by inbox id. */
  readonly undelivered: Set<string>;
  /** Prompts being sent now: the turn waits for their answers. */
  submitting: number;
  /** A command was sent and OpenCode has not enqueued it yet: `session.command` names no id. */
  commandPending: boolean;
  /** Whether an execution of the session runs now. */
  running: boolean;
  /** The last execution's failure, unless a later one ran on. */
  failure: OpenCodeFailure | undefined;
  /** OpenCode stopped the run on its own (`inactivity`, `shutdown`, …). */
  stoppedBy: string | undefined;
  /** The person stopped it: its end is an abort. */
  interruptRequested: boolean;
  /** The person was told OpenCode tries a refused request again, since the last step ended. */
  retryTold: boolean;
  readonly ended: Deferred.Deferred<void>;
}

const newOpenCodeTurn = (turnId: TurnId): OpenCodeTurn => ({
  turnId,
  undelivered: new Set(),
  submitting: 0,
  commandPending: false,
  running: false,
  failure: undefined,
  stoppedBy: undefined,
  interruptRequested: false,
  retryTold: false,
  ended: Deferred.makeUnsafe<void>(),
});

/** A background job as the adapter has told it. */
interface OpenCodeJob {
  running: boolean;
  /** OpenCode's latest update of it. */
  info?: JobInfo;
  /** The tool call that started it. */
  call: string | undefined;
  /** What it returned, read from its result in the inbox before its end is told. */
  result: string | undefined;
}

/** What tells whose an ask is: the sessions each was made from, and the jobs that run them. */
type OpenCodeAskOwners = Pick<
  OpenCodeSessionContext,
  "openCodeSessionId" | "relatedSessions" | "jobs"
>;

/**
 * The job of the helper still working whose session asked, or one of whose subagents did: its ask
 * outlives the turn, since the helper waits on the answer. The nearest session a subagent job runs
 * decides: a stopped helper's ask is nobody's, though the helper that started it works on. The
 * session's own asks are no helper's.
 */
function openCodeAskingHelper(context: OpenCodeAskOwners, sessionId: string): string | undefined {
  for (
    let at: string | undefined = sessionId;
    at !== undefined && at !== context.openCodeSessionId;
    at = context.relatedSessions.get(at)
  ) {
    for (const job of context.jobs.values()) {
      if (job.info?.kind === "subagent" && job.info.childSessionID === at) {
        return job.running ? job.info.id : undefined;
      }
    }
  }
  return undefined;
}

/**
 * The asks that end now, by id. At a turn's end (no `stopped`): each one no working helper waits
 * on. When a helper stops (`stopped`, its job's child session): each one asked in that helper or
 * a subagent of it that no other working helper waits on; the session's own wait for its turn.
 */
export function openCodeAsksEnding(
  owners: OpenCodeAskOwners,
  asks: ReadonlyArray<{ readonly id: string; readonly sessionID: string }>,
  stopped?: string,
): ReadonlyArray<string> {
  const within = (sessionId: string) => {
    for (
      let at: string | undefined = sessionId;
      at !== undefined && at !== owners.openCodeSessionId;
      at = owners.relatedSessions.get(at)
    ) {
      if (at === stopped) return true;
    }
    return false;
  };
  return asks
    .filter(
      (ask) =>
        (stopped === undefined || within(ask.sessionID)) &&
        openCodeAskingHelper(owners, ask.sessionID) === undefined,
    )
    .map((ask) => ask.id);
}

/** A helper's ask names its helper (`agentId`), as its job's task does. */
const helperOf = (context: OpenCodeAskOwners, sessionId: string) => {
  const helper = openCodeAskingHelper(context, sessionId);
  return helper === undefined ? {} : { agentId: helper };
};

interface OpenCodeToolCall {
  readonly name: string;
  readonly messageId: string;
  input: Readonly<Record<string, unknown>>;
}

interface OpenCodeSessionContext {
  session: ProviderSession;
  /** A crewmate's thread: its gate answers every ask in the person's place. */
  readonly threadSetup: OpenCodeThreadSetup | undefined;
  readonly client: OpenCodeClient;
  readonly server: OpenCodeServerConnection;
  readonly directory: string;
  readonly openCodeSessionId: string;
  /**
   * The session and its subagents' sessions, each to the session it was made from: their asks and
   * their steps are the thread's.
   */
  readonly relatedSessions: Map<string, string | undefined>;
  /**
   * The models OpenCode lists, by `provider/model`, read when a turn needs one and read again
   * once OpenCode says its models changed.
   */
  readonly models: Map<string, ModelInfo>;
  /**
   * Settles once OpenCode has loaded the session's directory, or gave up on it: until then it lists
   * none of the directory's models, agents or MCP servers, and an empty list says nothing.
   */
  readonly catalogReady: Promise<void>;
  /** The plan agent's own allowed edit paths, kept allowed under plan mode's edit deny. */
  planPaths: ReadonlyArray<PermissionRule> | undefined;
  /** What the session runs with as Mate last set it: each is set again only when it changes. */
  readonly applied: {
    model: string | undefined;
    agent: string | undefined;
    rules: string | undefined;
    instructions: string | undefined;
  };
  /** Each tool call of the session, by call id, while it runs. */
  readonly tools: Map<string, OpenCodeToolCall>;
  /** Each text or reasoning item's text streamed so far. */
  readonly streamedText: Map<string, string>;
  readonly pendingPermissions: Map<string, OpenCodePermissionAsked>;
  readonly pendingForms: Map<string, FormInfo>;
  /** The steps the session and its subagents ran since the last turn ended, for the bill. */
  readonly turnUsage: ReturnType<typeof makeOpenCodeTurnUsage>;
  /** The window of the model the last step ran on. */
  contextWindow: number | undefined;
  /** The session's total cost so far, as OpenCode reports it. */
  sessionCost: number | undefined;
  /** The session's inbox items OpenCode has not delivered yet, by inbox id, and their kind. */
  readonly inbox: Map<string, SessionInboxItem["type"]>;
  /** The person's messages among them, as zcp hears of them (mateServing.ts). */
  readonly unread: UnreadMessages;
  /** A finished job's result left the inbox since the session last said it was caught up. */
  resultsTaken: boolean;
  /** The background jobs of the session and its subagents, by job id. */
  readonly jobs: Map<string, OpenCodeJob>;
  /** The turn running now: Mate's send's, or one OpenCode started by itself. */
  activeTurn: OpenCodeTurn | undefined;
  readonly promptSemaphore: Semaphore.Semaphore;
  readonly firstConnection: Deferred.Deferred<void, ProviderAdapterRequestError>;
  /**
   * One-shot guard flipped by `stopOpenCodeContext` / `emitUnexpectedExit`.
   * The session lifecycle is owned by `sessionScope`; this Ref exists only
   * so concurrent callers can race the transition safely via `getAndSet`.
   */
  readonly stopped: Ref.Ref<boolean>;
  /**
   * Sole lifecycle handle for the session. Closing this scope aborts the
   * event subscription, interrupts the fibers forked into it and tears down
   * the OpenCode server process for scope-owned servers.
   */
  readonly sessionScope: Scope.Closeable;
}

export interface OpenCodeAdapterLiveOptions {
  readonly instanceId?: ProviderInstanceId;
  readonly environment?: NodeJS.ProcessEnv;
  readonly nativeEventLogPath?: string;
  readonly nativeEventLogger?: EventNdjsonLogger;
}

const nowIso = Effect.map(DateTime.now, DateTime.formatIso);

const isoFromEpochMs = (value: number) =>
  DateTime.make(value).pipe(
    Option.match({
      onNone: () => undefined,
      onSome: DateTime.formatIso,
    }),
  );

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const trimText = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;

/**
 * Map a tagged OpenCodeRuntimeError produced by {@link runOpenCodeSdk} into
 * the adapter-boundary `ProviderAdapterRequestError`.
 */
const isProviderAdapterRequestError = Schema.is(ProviderAdapterRequestError);

/** A session's permission rules as one comparable string: they are sent again only when it changes. */
const permissionRulesKey = (rules: ReadonlyArray<PermissionRule>) =>
  rules.map((rule) => `${rule.effect} ${rule.action} ${rule.resource}`).join("\n");

const toRequestError = (cause: OpenCodeRuntimeError): ProviderAdapterRequestError =>
  new ProviderAdapterRequestError({
    provider: PROVIDER,
    method: cause.operation,
    detail: cause.detail,
    cause: cause.cause,
  });

/** A call to the session's server, bounded, its failure the adapter's. */
const request = <A>(operation: string, fn: (signal: AbortSignal) => Promise<A>) =>
  runOpenCodeSdk(operation, fn).pipe(
    Effect.mapError(toRequestError),
    Effect.timeoutOrElse({
      duration: "10 seconds",
      orElse: () =>
        Effect.fail(
          new ProviderAdapterRequestError({
            provider: PROVIDER,
            method: operation,
            detail: `OpenCode did not answer ${operation} within 10 seconds.`,
          }),
        ),
    }),
  );

const toProcessError = (threadId: ThreadId, cause: unknown): ProviderAdapterProcessError =>
  new ProviderAdapterProcessError({
    provider: PROVIDER,
    threadId,
    detail: OpenCodeRuntimeError.is(cause) ? cause.detail : openCodeRuntimeErrorDetail(cause),
    cause,
  });

type EventBaseInput = {
  readonly threadId: ThreadId;
  readonly turnId?: TurnId | undefined;
  readonly itemId?: string | undefined;
  readonly requestId?: string | undefined;
  readonly createdAt?: string | undefined;
  readonly raw?: unknown;
  /** The adapter's own mark on the event, read by the bridge. */
  readonly method?: string | undefined;
};

function toToolLifecycleItemType(toolName: string): ToolLifecycleItemType {
  switch (toolName.toLowerCase()) {
    case "shell":
      return "command_execution";
    case "edit":
    case "multiedit":
    case "write":
    case "patch":
    case "apply_patch":
      return "file_change";
    case "webfetch":
    case "websearch":
      return "web_search";
    case "generate_image":
      return "image_view";
    case "subagent":
      return "collab_agent_tool_call";
    default:
      return "dynamic_tool_call";
  }
}

function mapPermissionToRequestType(
  action: string,
): "command_execution_approval" | "file_read_approval" | "file_change_approval" {
  switch (action) {
    case "read":
      return "file_read_approval";
    case "edit":
      return "file_change_approval";
    default:
      // Every OpenCode permission needs an actionable approval in each client.
      return "command_execution_approval";
  }
}

export function openCodePendingPermissionAtTurnEnd(action: string) {
  return { requestType: mapPermissionToRequestType(action), decision: "cancel" };
}

function mapPermissionDecision(reply: "once" | "always" | "reject"): string {
  switch (reply) {
    case "once":
      return "accept";
    case "always":
      return "acceptAlways";
    case "reject":
    default:
      return "decline";
  }
}

/**
 * Why a declined ask stops: OpenCode ends the whole execution on a rejection
 * without a message, so a decline says why and the model carries on without it.
 */
const declinedNote = (action: string, resources: ReadonlyArray<string>) =>
  `The user declined the ${action} request${resources.length === 0 ? "" : ` (${resources.join(", ")})`}. Do not retry it; continue without it or ask the user how to proceed.`;

/**
 * Why a turn that is Summarise failed: OpenCode refused the compaction asked for, in its words.
 * One it started by itself leaves the turn going, so it is only a warning (undefined).
 */
export const openCodeSummariseFailure = (failed: {
  readonly reason: "auto" | "manual";
  readonly error: { readonly message: string };
}) =>
  failed.reason === "manual" ? { message: failed.error.message, usageLimited: false } : undefined;

// A gateway answers an overload with HTTP 429 too, which OpenCode types as provider.rate-limit:
// only the upstream error's own type or code in the body tells it from a limit.
const decodeUpstreamError = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      error: Schema.Struct({
        type: Schema.optional(Schema.Unknown),
        code: Schema.optional(Schema.Unknown),
      }),
    }),
  ),
);
const SERVER_FAULTS = new Set<unknown>([
  "server_error",
  "overloaded_error",
  "server_is_overloaded",
]);

/** The model's service is overloaded: no limit of the person's, it passes by itself. */
const openCodeOverloaded = (error: SessionStructuredError) =>
  error.type === "provider.rate-limit" &&
  Option.exists(decodeUpstreamError(error.response?.body), ({ error: upstream }) => {
    const reasons = [upstream.type, upstream.code];
    return (
      reasons.some((reason) => SERVER_FAULTS.has(reason)) &&
      !reasons.some((reason) => typeof reason === "string" && /limit|quota/.test(reason))
    );
  });

/**
 * A quota or rate refusal: a usage limit, a pause until the plan's window resets. An empty balance
 * is typed a quota too, but answered with 402 and never resets.
 */
const openCodeLimited = (error: SessionStructuredError) =>
  (error.type === "provider.quota" && error.status !== 402) ||
  (error.type === "provider.rate-limit" && !openCodeOverloaded(error));

/** Who serves the model, in the person's words: a provider signed in by key by its name. */
const openCodeServiceName = (model: string | undefined) =>
  openCodeKeyProviderOfModel(model)?.name ?? "The model's service";

/**
 * What a failed execution says, for the model its turn ran on (`provider/model`). A usage limit is
 * a pause until the plan's window resets — except from a provider signed in by key, which has no
 * plan: there it is that provider rate-limiting, said in its name. An overloaded service is said
 * so. A key such a provider refused is said with who replaces it: the organization's where the
 * Mate is automated.
 */
export function openCodeExecutionFailure(
  error: SessionStructuredError,
  model: string | undefined,
  automated: boolean,
): OpenCodeFailure {
  const message = trimText(error.message) ?? "OpenCode session failed.";
  const keyProvider = openCodeKeyProviderOfModel(model);
  if (error.type === "provider.auth" && keyProvider !== undefined)
    return { message: openCodeKeyRefusedWords(keyProvider, automated), usageLimited: false };
  if (openCodeOverloaded(error))
    return {
      message: `${openCodeServiceName(model)} is overloaded right now. Send again in a moment.`,
      usageLimited: false,
    };
  if (!openCodeLimited(error)) return { message, usageLimited: false };
  return keyProvider === undefined
    ? { message, usageLimited: true }
    : {
        message: `${keyProvider.name} is rate-limiting requests. Send again in a moment.`,
        usageLimited: false,
      };
}

/**
 * OpenCode counts the first request as attempt 1: a request refused twice in a row is no blip, and
 * the person is told from its next try on, or at once when OpenCode announces a long wait before
 * the next try (a provider's retry-after).
 */
const RETRY_TOLD_FROM_ATTEMPT = 3;
const RETRY_TOLD_FROM_WAIT_MS = 10_000;

/**
 * What the person reads, once an outage, while OpenCode tries a refused request again by itself:
 * why, in words that stay true once it is over. A throttle is the service limiting requests,
 * whoever serves the model; the plan's limit is a quota.
 */
export function openCodeRetryWords(error: SessionStructuredError, model: string | undefined) {
  const service = openCodeServiceName(model);
  const why = openCodeOverloaded(error)
    ? `${service} was overloaded`
    : error.type === "provider.rate-limit"
      ? `${service} was limiting requests`
      : openCodeLimited(error) && openCodeKeyProviderOfModel(model) === undefined
        ? "The usage limit was reached"
        : `${service} failed (${trimText(error.message)?.replace(/\.$/, "") ?? "no reason given"})`;
  return `${why}, so OpenCode tried again by itself.`;
}

/** An event's session: its own, the asking form's or the job's. */
function openCodeEventSessionId(event: OpenCodeEvent): string | undefined {
  if (event.type === "form.created") return event.data.form.sessionID;
  if (event.type === "experimental.job.updated") return event.data.info.sessionID;
  const data = (event as { readonly data?: unknown }).data;
  return isRecord(data) && typeof data.sessionID === "string" ? data.sessionID : undefined;
}

type OpenCodeToolContent = OpenCodeEventOf<"session.tool.success">["data"]["content"];

/** A tool's text result. */
const toolOutput = (content: OpenCodeToolContent) =>
  content.flatMap((part) => (part.type === "text" && part.text ? [part.text] : [])).join("\n");

/** The pictures a tool returned, as data URLs (`spi/toolCall.ts` reads them). */
const toolAttachments = (content: OpenCodeToolContent) =>
  content.flatMap((part) =>
    part.type === "file" && part.uri.startsWith("data:")
      ? [{ url: part.uri, mime: part.mime }]
      : [],
  );

/** `todowrite`'s todos as the turn's plan. */
function todoPlan(metadata: unknown) {
  const todos = isRecord(metadata) && Array.isArray(metadata.todos) ? metadata.todos : undefined;
  if (todos === undefined) return undefined;
  return todos.flatMap((todo: unknown) => {
    if (!isRecord(todo) || todo.status === "cancelled") return [];
    return [
      {
        step: trimText(todo.content) ?? "Task",
        status:
          todo.status === "completed"
            ? ("completed" as const)
            : todo.status === "in_progress"
              ? ("inProgress" as const)
              : ("pending" as const),
      },
    ];
  });
}

/**
 * An MCP entry as `opencode.json` holds it (OpenCode 1's shape, which OpenCode 2 still reads),
 * in OpenCode 2's own, for a live add.
 */
function openCodeMcpAddConfig(entry: Readonly<Record<string, unknown>>): McpAddConfig {
  const { enabled, oauth, timeout, ...rest } = entry;
  const snakeOauth = isRecord(oauth)
    ? Object.fromEntries(
        Object.entries({
          client_id: oauth.clientId,
          client_secret: oauth.clientSecret,
          scope: oauth.scope,
          callback_port: oauth.callbackPort,
          redirect_uri: oauth.redirectUri,
        }).filter(([, value]) => value !== undefined),
      )
    : oauth;
  return {
    ...rest,
    ...(enabled === false ? { disabled: true } : {}),
    ...(typeof timeout === "number" ? { timeout: { catalog: timeout, execution: timeout } } : {}),
    ...(snakeOauth === undefined ? {} : { oauth: snakeOauth }),
  } as unknown as McpAddConfig;
}

/** What OpenCode announces that a sign-in's reads wait on: its integrations, credentials and servers. */
const OPENCODE_SIGN_IN_CHANGES = [
  "integration.updated",
  "credential.updated",
  "credential.switched",
  "mcp.status.changed",
] as const;

/** The MCP calls of a session's OpenCode server, in its directory, for the MCP tab. */
const openCodeMcpClient = (
  client: OpenCodeClient,
  directory: string,
  catalogReady: Promise<void>,
): OpenCodeMcpClient => {
  const location = openCodeLocation(directory);
  const integrationOf = async (name: string) =>
    (await client.mcp.list(location)).data.find((server) => server.name === name)?.integrationID;
  return {
    status: () => catalogReady.then(() => client.mcp.list(location)).then((result) => result.data),
    connect: (name) => client.mcp.connect({ server: name, ...location }),
    disconnect: (name) => client.mcp.disconnect({ server: name, ...location }),
    add: (name, config) =>
      client.mcp.add({ server: name, ...location, config: openCodeMcpAddConfig(config) }),
    startAuth: async (name) => {
      const integrationID = await integrationOf(name);
      if (integrationID === undefined) return undefined;
      const { data } = await client.integration.get({ integrationID, ...location });
      const method = data.methods.find((each) => each.type === "oauth");
      if (method?.type !== "oauth") return undefined;
      const { data: attempt } = await client.integration.oauth.connect({
        integrationID,
        methodID: method.id,
        ...location,
      });
      return { integrationID, attemptID: attempt.attemptID, url: attempt.url };
    },
    authStatus: (signIn) =>
      client.integration.oauth
        .status({ integrationID: signIn.integrationID, attemptID: signIn.attemptID, ...location })
        .then((result) => result.data),
    removeAuth: async (name) => {
      const integrationID = await integrationOf(name);
      if (integrationID === undefined) return;
      const { data } = await client.integration.get({ integrationID, ...location });
      // A credential lent by another integration (`experimental.identity`) is that one's to drop.
      for (const connection of data.connections) {
        if (connection.type === "credential" && connection.experimental?.identity === undefined) {
          await client.credential.remove({ credentialID: connection.id });
        }
      }
    },
    whenRead: async (read, done, signal) => {
      // Its own, so the subscription ends with the read whichever way the read ends.
      const subscription = new AbortController();
      const stop = () => subscription.abort();
      signal.addEventListener("abort", stop, { once: true });
      try {
        const changes = client.event.subscribe({
          types: OPENCODE_SIGN_IN_CHANGES,
          signal: subscription.signal,
        });
        const events = changes[Symbol.asyncIterator]();
        // Its first event says the stream is open: a change from here on is heard.
        await events.next();
        for (;;) {
          const answer = await read();
          if (done(answer)) return answer;
          if ((await events.next()).done === true) throw new Error("OpenCode's events ended.");
        }
      } finally {
        signal.removeEventListener("abort", stop);
        subscription.abort();
      }
    },
  };
};

const ensureSessionContext = Effect.fn("ensureSessionContext")(function* (
  sessions: ReadonlyMap<ThreadId, OpenCodeSessionContext>,
  threadId: ThreadId,
) {
  const session = sessions.get(threadId);
  if (!session) {
    return yield* new ProviderAdapterSessionNotFoundError({
      provider: PROVIDER,
      threadId,
    });
  }
  if (yield* Ref.get(session.stopped)) {
    return yield* new ProviderAdapterSessionClosedError({
      provider: PROVIDER,
      threadId,
    });
  }
  return session;
});

/** Stops what the session runs, best effort: its server may already be gone. */
const interruptRemote = (context: OpenCodeSessionContext) =>
  runOpenCodeSdk("session.interrupt", (signal) =>
    context.client.session.interrupt({ sessionID: context.openCodeSessionId }, { signal }),
  ).pipe(Effect.timeout("1 second"), Effect.ignore({ log: true }));

const stopOpenCodeContext = Effect.fn("stopOpenCodeContext")(function* (
  context: OpenCodeSessionContext,
) {
  // Race-safe one-shot: first caller flips the flag, everyone else no-ops.
  if (yield* Ref.getAndSet(context.stopped, true)) {
    return false;
  }
  yield* Deferred.fail(
    context.firstConnection,
    new ProviderAdapterRequestError({
      provider: PROVIDER,
      method: "event.subscribe",
      detail: "OpenCode session stopped before the event stream connected.",
    }),
  ).pipe(Effect.ignore);
  yield* context.unread.none;
  const turn = context.activeTurn;
  context.activeTurn = undefined;
  if (turn !== undefined) {
    yield* interruptRemote(context);
    yield* Deferred.succeed(turn.ended, undefined);
  }
  // Closing the session scope interrupts every fiber forked into it and
  // runs each finalizer registered — the subscription's abort, the child
  // process termination.
  yield* Scope.close(context.sessionScope, Exit.void);
  return true;
});

export function makeOpenCodeAdapter(
  openCodeSettings: OpenCodeSettings,
  options?: OpenCodeAdapterLiveOptions,
) {
  return Effect.gen(function* () {
    const boundInstanceId = options?.instanceId ?? ProviderInstanceId.make("opencode");
    const serverConfig = yield* ServerConfig;
    const readPersona = yield* makePersonaReader(yield* ServerSettingsService);
    const openCodeRuntime = yield* OpenCodeRuntime;
    const threadPolicies = yield* readOpenCodeThreadPolicies;
    const crypto = yield* SecureRandom.SecureRandom;
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const unreadOf = yield* makeUnreadMessages(serverConfig.stateDir);
    const nativeEventLogger =
      options?.nativeEventLogger ??
      (options?.nativeEventLogPath !== undefined
        ? yield* makeEventNdjsonLogger(options.nativeEventLogPath, {
            stream: "native",
          })
        : undefined);
    // Only close loggers we created. If the caller passed one in via
    // `options.nativeEventLogger`, they own its lifecycle.
    const managedNativeEventLogger =
      options?.nativeEventLogger === undefined ? nativeEventLogger : undefined;
    const runtimeEvents = yield* Queue.unbounded<ProviderRuntimeEvent>();
    const sessions = new Map<ThreadId, OpenCodeSessionContext>();
    const deleteContextIfCurrent = (context: OpenCodeSessionContext) => {
      if (sessions.get(context.session.threadId) === context) {
        sessions.delete(context.session.threadId);
      }
    };
    const awaitOpenCodeContextReady = Effect.fn("awaitOpenCodeContextReady")(function* (
      context: OpenCodeSessionContext,
    ) {
      yield* Deferred.await(context.firstConnection);
      const current = yield* ensureSessionContext(sessions, context.session.threadId);
      if (current !== context) {
        return yield* new ProviderAdapterSessionClosedError({
          provider: PROVIDER,
          threadId: context.session.threadId,
        });
      }
      return current;
    });
    const randomUUIDv4 = crypto.uuidV4().pipe(
      Effect.mapError(
        (cause) =>
          new ProviderAdapterRequestError({
            provider: PROVIDER,
            method: "crypto/randomUUIDv4",
            detail: "Failed to generate OpenCode runtime identifier.",
            cause,
          }),
      ),
    );
    let messageIdEpochMillis = -1;
    let messageIdCounter = 0;
    // Mate names each prompt's inbox id, so OpenCode's receipts say which are the turn's. Keep
    // OpenCode's sortable native shape so equal-time messages retain their order.
    const makeOpenCodeMessageId = Effect.fn("makeOpenCodeMessageId")(function* () {
      const epochMillis = DateTime.toEpochMillis(yield* DateTime.now);
      if (epochMillis !== messageIdEpochMillis) {
        messageIdEpochMillis = epochMillis;
        messageIdCounter = 0;
      }
      messageIdCounter += 1;
      const encodedTime = BigInt.asUintN(
        48,
        BigInt(epochMillis) * 0x1000n + BigInt(messageIdCounter),
      )
        .toString(16)
        .padStart(12, "0");
      const randomBytes = yield* crypto.randomBytes(14).pipe(
        Effect.mapError(
          (cause) =>
            new ProviderAdapterRequestError({
              provider: PROVIDER,
              method: "crypto/randomBytes",
              detail: "Failed to generate an OpenCode message identifier.",
              cause,
            }),
        ),
      );
      const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
      const random = Array.from(randomBytes, (byte) => alphabet[byte % alphabet.length]).join("");
      return `msg_${encodedTime}${random}`;
    });
    const buildEventBase = (input: EventBaseInput) =>
      Effect.all({
        eventId: randomUUIDv4.pipe(Effect.map(EventId.make)),
        createdAt: input.createdAt === undefined ? nowIso : Effect.succeed(input.createdAt),
      }).pipe(
        Effect.map(({ eventId, createdAt }) => ({
          eventId,
          provider: PROVIDER,
          threadId: input.threadId,
          createdAt,
          ...(input.turnId ? { turnId: input.turnId } : {}),
          ...(input.itemId ? { itemId: RuntimeItemId.make(input.itemId) } : {}),
          ...(input.requestId ? { requestId: RuntimeRequestId.make(input.requestId) } : {}),
          ...(input.raw !== undefined
            ? {
                raw: {
                  source: "opencode.sdk.event" as const,
                  ...(input.method === undefined ? {} : { method: input.method }),
                  payload: input.raw,
                },
              }
            : {}),
        })),
      );

    // Layer-level finalizer: when the adapter layer shuts down, stop every
    // session, so no OpenCode child process outlives it.
    yield* Effect.addFinalizer(() =>
      Effect.gen(function* () {
        const contexts = [...sessions.values()];
        sessions.clear();
        yield* Effect.forEach(
          contexts,
          (context) => Effect.ignoreCause(stopOpenCodeContext(context)),
          { concurrency: "unbounded", discard: true },
        );
        // Close the logger after session teardown so final lifecycle events
        // emitted during shutdown still get written.
        if (managedNativeEventLogger !== undefined) {
          yield* managedNativeEventLogger.close();
        }
      }).pipe(Effect.ensuring(Queue.shutdown(runtimeEvents))),
    );

    const emit = (event: ProviderRuntimeEvent) =>
      Queue.offer(runtimeEvents, event).pipe(Effect.asVoid);
    const writeNativeEventBestEffort = (
      threadId: ThreadId,
      event: {
        readonly observedAt: string;
        readonly event: Record<string, unknown>;
      },
    ) =>
      nativeEventLogger
        ? nativeEventLogger.write(event, threadId).pipe(Effect.ignoreCause)
        : Effect.void;

    const emitTurnUsage = Effect.fn("emitTurnUsage")(function* (
      context: OpenCodeSessionContext,
      turnId: TurnId,
      raw?: unknown,
    ) {
      const base = { threadId: context.session.threadId, turnId, raw };
      const measured = yield* Effect.try({
        try: () => context.turnUsage.complete(context.openCodeSessionId, turnId),
        catch: (cause) =>
          new ProviderAdapterProcessError({
            provider: PROVIDER,
            threadId: context.session.threadId,
            detail: "Exact OpenCode usage accounting failed.",
            cause,
          }),
      }).pipe(
        Effect.catch((error) =>
          Effect.gen(function* () {
            yield* emit({
              ...(yield* buildEventBase(base)),
              type: "runtime.warning",
              payload: { message: error.detail, detail: String(error.cause) },
            });
            return [];
          }),
        ),
      );
      for (const payload of measured) {
        yield* emit({ ...(yield* buildEventBase(base)), type: "turn.usage.completed", payload });
      }
    });

    /**
     * Asks still open when their turn ends, or when the helper that asked stops (`stopped`, its
     * job's child session), close, and OpenCode is told so (rejected), so nothing there waits on
     * them (`openCodeAsksEnding`). A helper still working keeps its own: it waits on the answer,
     * which the person can still give.
     */
    const closePendingRequests = Effect.fn("closePendingRequests")(function* (
      context: OpenCodeSessionContext,
      turnId: TurnId | undefined,
      raw: unknown,
      stopped?: string,
    ) {
      const ending = new Set(
        openCodeAsksEnding(
          context,
          [...context.pendingPermissions.values(), ...context.pendingForms.values()],
          stopped,
        ),
      );
      const permissions = [...context.pendingPermissions.values()].filter((ask) =>
        ending.has(ask.id),
      );
      const forms = [...context.pendingForms.values()].filter((form) => ending.has(form.id));
      for (const ask of permissions) {
        context.pendingPermissions.delete(ask.id);
        yield* replyPermission(context, ask, "reject").pipe(
          Effect.ignore({ log: true }),
          Effect.forkIn(context.sessionScope),
        );
      }
      for (const form of forms) {
        context.pendingForms.delete(form.id);
        yield* request("form.cancel", (signal) =>
          context.client.session.form.cancel(
            { sessionID: form.sessionID, formID: form.id },
            { signal },
          ),
        ).pipe(Effect.ignore({ log: true }), Effect.forkIn(context.sessionScope));
      }
      for (const ask of permissions) {
        yield* emit({
          ...(yield* buildEventBase({
            threadId: context.session.threadId,
            turnId,
            requestId: ask.id,
            raw,
          })),
          type: "request.resolved",
          payload: openCodePendingPermissionAtTurnEnd(ask.action),
        });
      }
      for (const form of forms) {
        yield* emit({
          ...(yield* buildEventBase({
            threadId: context.session.threadId,
            turnId,
            requestId: form.id,
            raw,
          })),
          type: "user-input.resolved",
          payload: userInputSuperseded,
        });
      }
    });

    /** Ends the turn once: completed, failed or aborted, as its state says. */
    const endTurn = Effect.fn("endTurn")(function* (
      context: OpenCodeSessionContext,
      turn: OpenCodeTurn,
      raw?: unknown,
    ) {
      if (context.activeTurn !== turn) return;
      context.activeTurn = undefined;
      const failure = turn.interruptRequested ? undefined : turn.failure;
      const { activeTurnId: _ended, lastError: _previous, ...rest } = context.session;
      context.session = {
        ...rest,
        status: failure === undefined ? "ready" : "error",
        ...(failure === undefined ? {} : { lastError: failure.message }),
        updatedAt: yield* nowIso,
      };
      context.tools.clear();
      context.streamedText.clear();
      yield* context.unread.none;
      yield* closePendingRequests(context, turn.turnId, raw);
      yield* emitTurnUsage(context, turn.turnId, raw);
      // Every finished job's result OpenCode held went to the model: none waits for a turn.
      if (context.resultsTaken && ![...context.inbox.values()].includes("synthetic")) {
        context.resultsTaken = false;
        yield* emit({
          ...(yield* buildEventBase({
            threadId: context.session.threadId,
            raw: raw ?? {},
            method: "opencode/caught-up",
          })),
          type: "session.state.changed",
          payload: { state: "ready" },
        });
      }
      const base = yield* buildEventBase({
        threadId: context.session.threadId,
        turnId: turn.turnId,
        raw,
      });
      if (turn.interruptRequested || (failure === undefined && turn.stoppedBy !== undefined)) {
        yield* emit({
          ...base,
          type: "turn.aborted",
          payload: {
            reason: turn.interruptRequested
              ? "Interrupted by user."
              : `OpenCode stopped the run (${turn.stoppedBy}).`,
          },
        });
      } else {
        yield* emit({
          ...base,
          type: "turn.completed",
          payload: {
            state: failure === undefined ? "completed" : "failed",
            // The session's total so far, as Claude reports its own.
            ...(context.sessionCost !== undefined ? { totalCostUsd: context.sessionCost } : {}),
            ...(failure === undefined ? {} : { errorMessage: failure.message }),
            ...(failure?.usageLimited ? { terminalReason: "usage_limit" } : {}),
          },
        });
      }
      yield* Deferred.succeed(turn.ended, undefined);
    });

    /**
     * Ends the turn when nothing of it is left: no execution running, no
     * prompt being sent, and — unless the person stopped it — every prompt
     * it sent delivered.
     */
    const settleTurn = (context: OpenCodeSessionContext, turn: OpenCodeTurn, raw?: unknown) => {
      if (context.activeTurn !== turn || turn.running || turn.submitting > 0) return Effect.void;
      if (!turn.interruptRequested && (turn.commandPending || turn.undelivered.size > 0)) {
        return Effect.void;
      }
      return endTurn(context, turn, raw);
    };

    /**
     * Opens the turn of a run OpenCode started by itself, with no send of Mate's: a finished
     * job's result woke the session. The run's end is the turn's, as for a send's turn.
     */
    const openSelfTurn = Effect.fn("openSelfTurn")(function* (
      context: OpenCodeSessionContext,
      raw: unknown,
    ) {
      const turnId = TurnId.make(`opencode-turn-${yield* randomUUIDv4}`);
      const updatedAt = yield* nowIso;
      // A send that opened its turn meanwhile takes the run.
      if (context.activeTurn !== undefined) return;
      context.activeTurn = newOpenCodeTurn(turnId);
      const { lastError: _previous, ...rest } = context.session;
      context.session = { ...rest, status: "running", activeTurnId: turnId, updatedAt };
      yield* emit({
        ...(yield* buildEventBase({
          threadId: context.session.threadId,
          turnId,
          raw,
          // Told from the turn of a send the engine has in flight by this mark alone.
          method: "opencode/self-turn-start",
        })),
        type: "turn.started",
        payload: context.session.model ? { model: context.session.model } : {},
      });
    });

    /** A job's update as a task event; the job's result, read from the inbox, is its report. */
    const onJobUpdated = Effect.fn("onJobUpdated")(function* (
      context: OpenCodeSessionContext,
      turn: OpenCodeTurn | undefined,
      job: JobInfo,
      raw: unknown,
    ) {
      const known = context.jobs.get(job.id) ?? {
        running: false,
        call: undefined,
        result: undefined,
      };
      context.jobs.set(job.id, known);
      const task = openCodeJobTask(job, {
        running: known.running,
        child: job.sessionID !== context.openCodeSessionId,
        call: known.call,
        result: known.result,
      });
      known.running = job.status === "running";
      known.info = job;
      if (!known.running) known.result = undefined;
      if (job.kind === "subagent") {
        // Its session is the thread's, also when its creation came before this server was there
        // to see it (a Mate restarted while the helper worked).
        context.relatedSessions.set(job.childSessionID, job.sessionID);
        // OpenCode drops the asks of a stopped helper without a word: they close here.
        if (!known.running)
          yield* closePendingRequests(context, turn?.turnId, raw, job.childSessionID);
      }
      if (task === undefined) return;
      yield* emit({
        ...(yield* buildEventBase({
          threadId: context.session.threadId,
          turnId: turn?.turnId,
          raw,
        })),
        ...task,
      });
    });

    const emitUnexpectedExit = Effect.fn("emitUnexpectedExit")(function* (
      context: OpenCodeSessionContext,
      message: string,
    ) {
      // Atomic one-shot: the event pump and the server-exit watcher race here.
      if (yield* Ref.getAndSet(context.stopped, true)) {
        return;
      }
      yield* Deferred.fail(
        context.firstConnection,
        new ProviderAdapterRequestError({
          provider: PROVIDER,
          method: "event.subscribe",
          detail: "OpenCode session exited before the event stream connected.",
        }),
      ).pipe(Effect.ignore);
      const turn = context.activeTurn;
      context.activeTurn = undefined;
      deleteContextIfCurrent(context);
      // Emit lifecycle events BEFORE tearing down the scope: both callers run
      // in fibers forked into it, and closing it interrupts them.
      if (turn) yield* emitTurnUsage(context, turn.turnId).pipe(Effect.ignore);
      yield* emit({
        ...(yield* buildEventBase({
          threadId: context.session.threadId,
          turnId: turn?.turnId,
        })),
        type: "runtime.error",
        payload: {
          message,
          class: "process_exit",
        },
      }).pipe(Effect.ignore);
      yield* emit({
        ...(yield* buildEventBase({
          threadId: context.session.threadId,
          turnId: turn?.turnId,
        })),
        type: "session.exited",
        payload: {
          reason: message,
          recoverable: false,
          exitKind: "error",
        },
      }).pipe(Effect.ignore);
      if (turn) yield* Deferred.succeed(turn.ended, undefined);
      yield* interruptRemote(context);
      yield* Scope.close(context.sessionScope, Exit.void);
    });

    const replyPermission = (
      context: OpenCodeSessionContext,
      ask: OpenCodePermissionAsked,
      decision: "once" | "always" | "reject",
      message?: string,
    ) =>
      request("permission.reply", (signal) =>
        context.client.permission.reply(
          {
            sessionID: ask.sessionID,
            requestID: ask.id,
            decision,
            ...(message === undefined ? {} : { message }),
          },
          { signal },
        ),
      );

    const openPermissionRequest = Effect.fn("openPermissionRequest")(function* (
      context: OpenCodeSessionContext,
      ask: OpenCodePermissionAsked,
      raw: unknown,
    ) {
      const resources = ask.resources.filter((resource) => resource !== "*");
      context.pendingPermissions.set(ask.id, ask);
      yield* emit({
        ...(yield* buildEventBase({
          threadId: context.session.threadId,
          turnId: context.activeTurn?.turnId,
          requestId: ask.id,
          raw,
        })),
        type: "request.opened",
        payload: {
          requestType: mapPermissionToRequestType(ask.action),
          detail:
            ask.action === "shell" && resources.length > 0
              ? resources.join("\n")
              : [ask.action.replaceAll("_", " "), ...resources].join("\n"),
          ...(ask.metadata === undefined ? {} : { args: ask.metadata }),
          ...helperOf(context, ask.sessionID),
          options: OPENCODE_APPROVAL_OPTIONS,
        },
      });
    });

    const onPermissionAsked = Effect.fn("onPermissionAsked")(function* (
      context: OpenCodeSessionContext,
      ask: OpenCodePermissionAsked,
      raw: unknown,
    ) {
      if (context.pendingPermissions.has(ask.id)) return;
      const threadSetup = context.threadSetup;
      if (threadSetup) {
        // A crewmate's ask, answered by its gate and never parked for a person. Replied outside
        // the pump, so a slow gate cannot hold back the session's other events.
        const call = ask.source ? context.tools.get(ask.source.id) : undefined;
        yield* threadSetup
          .decidePermission(ask, call && { tool: call.name, input: call.input })
          .pipe(
            Effect.flatMap((decided) =>
              replyPermission(context, ask, decided.reply, decided.message),
            ),
            Effect.ignore({ log: true }),
            Effect.forkIn(context.sessionScope),
          );
        return;
      }
      if (context.session.runtimeMode === "full-access") {
        // Full access means the person granted everything, but a subagent's
        // session runs on its own agent's rules. "once", never "always":
        // OpenCode keeps "always" for the whole project, so a full-access
        // thread would widen what a supervised one may do. A reply that
        // fails falls back to the dialog.
        yield* replyPermission(context, ask, "once").pipe(
          Effect.catch(() => openPermissionRequest(context, ask, raw)),
          Effect.forkIn(context.sessionScope),
        );
        return;
      }
      yield* openPermissionRequest(context, ask, raw);
    });

    const onFormCreated = Effect.fn("onFormCreated")(function* (
      context: OpenCodeSessionContext,
      form: FormInfo,
      raw: unknown,
    ) {
      if (context.pendingForms.has(form.id)) return;
      const turn = context.activeTurn;
      const mapped = openCodeFormQuestions(form);
      if ("unsupported" in mapped) {
        // Cancelling fails the asking execution: the turn ends failed, saying why.
        if (turn !== undefined) {
          turn.failure = {
            message: `OpenCode asked for ${mapped.unsupported}, which Mate can't show. The question was declined.`,
            usageLimited: false,
          };
        }
        yield* request("form.cancel", (signal) =>
          context.client.session.form.cancel(
            { sessionID: form.sessionID, formID: form.id },
            { signal },
          ),
        ).pipe(Effect.ignore({ log: true }), Effect.forkIn(context.sessionScope));
        return;
      }
      context.pendingForms.set(form.id, form);
      yield* emit({
        ...(yield* buildEventBase({
          threadId: context.session.threadId,
          turnId: turn?.turnId,
          requestId: form.id,
          raw,
        })),
        type: "user-input.requested",
        payload: { questions: mapped.questions, ...helperOf(context, form.sessionID) },
      });
    });

    const emitTextDelta = Effect.fn("emitTextDelta")(function* (
      context: OpenCodeSessionContext,
      turn: OpenCodeTurn,
      itemId: string,
      streamKind: "assistant_text" | "reasoning_text",
      delta: string,
      createdAt: string | undefined,
      raw: unknown,
    ) {
      if (delta.length === 0) return;
      context.streamedText.set(itemId, (context.streamedText.get(itemId) ?? "") + delta);
      yield* emit({
        ...(yield* buildEventBase({
          threadId: context.session.threadId,
          turnId: turn.turnId,
          itemId,
          createdAt,
          raw,
        })),
        type: "content.delta",
        payload: { streamKind, delta },
      });
    });

    /** A text's end: what its deltas left unsaid, then the message whole. */
    const endText = Effect.fn("endText")(function* (
      context: OpenCodeSessionContext,
      turn: OpenCodeTurn,
      itemId: string,
      streamKind: "assistant_text" | "reasoning_text",
      text: string,
      createdAt: string | undefined,
      raw: unknown,
    ) {
      const streamed = context.streamedText.get(itemId) ?? "";
      if (text.startsWith(streamed)) {
        yield* emitTextDelta(
          context,
          turn,
          itemId,
          streamKind,
          text.slice(streamed.length),
          createdAt,
          raw,
        );
      }
      context.streamedText.delete(itemId);
      if (streamKind !== "assistant_text") return;
      yield* emit({
        ...(yield* buildEventBase({
          threadId: context.session.threadId,
          turnId: turn.turnId,
          itemId,
          createdAt,
          raw,
        })),
        type: "item.completed",
        payload: {
          itemType: "assistant_message",
          status: "completed",
          title: "Assistant message",
          ...(text.length > 0 ? { detail: text } : {}),
        },
      });
    });

    const emitToolItem = Effect.fn("emitToolItem")(function* (
      context: OpenCodeSessionContext,
      turn: OpenCodeTurn,
      callId: string,
      call: OpenCodeToolCall,
      state:
        | { readonly status: "pending" | "running" }
        | {
            readonly status: "completed";
            readonly output: string;
            readonly attachments: ReadonlyArray<unknown>;
            /** How it ended, by its own result (`openCodeToolEnd`). */
            readonly ended: "completed" | "failed";
          }
        | { readonly status: "error"; readonly error: string },
      createdAt: string | undefined,
      raw: unknown,
    ) {
      const itemType = toToolLifecycleItemType(call.name);
      const command = trimText(call.input.command);
      const detail =
        state.status === "completed"
          ? trimText(state.output)
          : state.status === "error"
            ? trimText(state.error)
            : undefined;
      yield* emit({
        ...(yield* buildEventBase({
          threadId: context.session.threadId,
          turnId: turn.turnId,
          itemId: callId,
          createdAt,
          raw,
        })),
        type:
          state.status === "pending"
            ? "item.started"
            : state.status === "running"
              ? "item.updated"
              : "item.completed",
        payload: {
          itemType,
          status:
            state.status === "completed"
              ? state.ended
              : state.status === "error"
                ? "failed"
                : "inProgress",
          title: call.name,
          ...(detail ? { detail } : {}),
          // The calls of one assistant message are one batch.
          ...(state.status === "pending" ? { responseId: call.messageId } : {}),
          data: {
            tool: call.name,
            state: { ...state, input: call.input },
            ...(command !== undefined ? { command } : {}),
            ...(itemType === "file_change" ? { input: call.input } : {}),
            ...(state.status === "completed" &&
            (itemType === "command_execution" || itemType === "mcp_tool_call")
              ? { result: state.output }
              : {}),
          },
        },
      });
    });

    const emitPlan = Effect.fn("emitPlan")(function* (
      context: OpenCodeSessionContext,
      turn: OpenCodeTurn,
      metadata: unknown,
      raw: unknown,
    ) {
      const plan = todoPlan(metadata);
      if (plan === undefined) return;
      yield* emit({
        ...(yield* buildEventBase({
          threadId: context.session.threadId,
          turnId: turn.turnId,
          raw,
        })),
        type: "turn.plan.updated",
        payload: { plan },
      });
    });

    /** The events of the thread's own session, run or not. */
    const handleSessionEvent = Effect.fn("handleSessionEvent")(function* (
      context: OpenCodeSessionContext,
      turn: OpenCodeTurn | undefined,
      event: OpenCodeEvent,
    ) {
      switch (event.type) {
        case "session.renamed": {
          const title = trimText(event.data.title);
          if (title === undefined) return;
          yield* emit({
            ...(yield* buildEventBase({ threadId: context.session.threadId, raw: event })),
            type: "thread.metadata.updated",
            payload: { name: title, metadata: { sessionID: context.openCodeSessionId } },
          });
          return;
        }
        case "session.compaction.ended":
          yield* emit({
            ...(yield* buildEventBase({
              threadId: context.session.threadId,
              turnId: turn?.turnId,
              raw: event,
            })),
            type: "thread.state.changed",
            payload: { state: "compacted" },
          });
          return;
        case "session.retry.scheduled": {
          // Told once an outage, from a later try or a long wait on: every other try is OpenCode's own.
          const tells =
            turn !== undefined &&
            !turn.retryTold &&
            (event.data.attempt >= RETRY_TOLD_FROM_ATTEMPT ||
              event.data.at - event.created >= RETRY_TOLD_FROM_WAIT_MS);
          if (tells) turn.retryTold = true;
          yield* emit({
            ...(yield* buildEventBase({
              threadId: context.session.threadId,
              turnId: turn?.turnId,
              raw: event,
            })),
            type: "runtime.warning",
            payload: {
              message: tells
                ? openCodeRetryWords(event.data.error, context.session.model)
                : `OpenCode retry ${event.data.attempt}: ${event.data.error.message}`,
              ...(tells ? { forPerson: true as const } : {}),
              detail: event.data.error,
            },
          });
          return;
        }
        case "session.compaction.failed":
          if (turn !== undefined) {
            const refused = openCodeSummariseFailure(event.data);
            if (refused !== undefined) {
              turn.failure = refused;
              return;
            }
          }
          yield* emit({
            ...(yield* buildEventBase({
              threadId: context.session.threadId,
              turnId: turn?.turnId,
              raw: event,
            })),
            type: "runtime.warning",
            payload: {
              message: `OpenCode could not compact the conversation: ${event.data.error.message}`,
              detail: event.data.error,
            },
          });
          return;
        case "session.usage.updated":
          context.sessionCost = event.data.cost;
          return;
        case "session.inbox.enqueued": {
          context.inbox.set(event.data.inboxID, event.data.item.type);
          yield* context.unread.held(event.data.inboxID);
          const result = openCodeBackgroundResult(event.data.item);
          if (result === undefined) return;
          const job = context.jobs.get(result.job);
          if (job !== undefined) job.result = result.text;
          return;
        }
        case "session.inbox.delivered":
        case "session.inbox.cancelled":
          if (context.inbox.get(event.data.inboxID) === "synthetic") context.resultsTaken = true;
          context.inbox.delete(event.data.inboxID);
          yield* context.unread.gone(event.data.inboxID);
          return;
      }
    });

    /** The events of the turn's run, in the thread's own session. */
    const handleTurnEvent = Effect.fn("handleTurnEvent")(function* (
      context: OpenCodeSessionContext,
      turn: OpenCodeTurn,
      event: OpenCodeEvent,
    ) {
      const createdAt = "created" in event ? isoFromEpochMs(event.created) : undefined;
      switch (event.type) {
        case "session.inbox.enqueued":
          // The command just sent is the item that is none of the turn's prompts.
          if (turn.commandPending && !turn.undelivered.has(event.data.inboxID)) {
            turn.commandPending = false;
            turn.undelivered.add(event.data.inboxID);
          }
          return;
        case "session.inbox.delivered":
        case "session.inbox.cancelled":
          turn.undelivered.delete(event.data.inboxID);
          return yield* settleTurn(context, turn, event);
        case "session.execution.started":
          turn.running = true;
          turn.failure = undefined;
          turn.stoppedBy = undefined;
          return;
        case "session.execution.succeeded":
          turn.running = false;
          return yield* settleTurn(context, turn, event);
        case "session.execution.failed": {
          turn.running = false;
          const kept = yield* readAutomatedMateFile(serverConfig.stateDir).pipe(
            Effect.provideService(FileSystem.FileSystem, fileSystem),
          );
          const failure = openCodeExecutionFailure(
            event.data.error,
            context.session.model,
            kept?.automated === true,
          );
          turn.failure = failure;
          yield* emit({
            ...(yield* buildEventBase({
              threadId: context.session.threadId,
              turnId: turn.turnId,
              raw: event,
            })),
            type: "runtime.error",
            payload: {
              message: failure.message,
              class: failure.usageLimited ? "usage_limit" : "provider_error",
              detail: event.data.error,
            },
          });
          return yield* settleTurn(context, turn, event);
        }
        case "session.execution.interrupted":
          turn.running = false;
          if (!turn.interruptRequested) turn.stoppedBy = event.data.reason;
          return yield* settleTurn(context, turn, event);
        case "session.step.started":
          context.contextWindow = context.models.get(
            `${event.data.model.providerID}/${event.data.model.id}`,
          )?.limit.context;
          return;
        case "session.step.ended": {
          // The step is over: a later outage is told anew. Its tries all count in it, a reply
          // that starts and breaks again included.
          turn.retryTold = false;
          // Each step of the thread's own session leaves its context this full.
          const usage = openCodeContextUsage(event.data.tokens, context.contextWindow);
          if (usage === undefined) return;
          yield* emit({
            ...(yield* buildEventBase({
              threadId: context.session.threadId,
              turnId: turn.turnId,
              raw: event,
            })),
            type: "thread.token-usage.updated",
            payload: { usage },
          });
          return;
        }
        case "session.text.delta":
        case "session.reasoning.delta":
          return yield* emitTextDelta(
            context,
            turn,
            `${event.data.assistantMessageID}:${event.type === "session.text.delta" ? "text" : "reasoning"}:${event.data.ordinal}`,
            event.type === "session.text.delta" ? "assistant_text" : "reasoning_text",
            event.data.delta,
            createdAt,
            event,
          );
        case "session.text.ended":
        case "session.reasoning.ended":
          return yield* endText(
            context,
            turn,
            `${event.data.assistantMessageID}:${event.type === "session.text.ended" ? "text" : "reasoning"}:${event.data.ordinal}`,
            event.type === "session.text.ended" ? "assistant_text" : "reasoning_text",
            event.data.text,
            createdAt,
            event,
          );
        case "session.tool.input.started": {
          const call: OpenCodeToolCall = {
            name: event.data.name,
            messageId: event.data.assistantMessageID,
            input: {},
          };
          context.tools.set(event.data.id, call);
          return yield* emitToolItem(
            context,
            turn,
            event.data.id,
            call,
            { status: "pending" },
            createdAt,
            event,
          );
        }
        case "session.tool.called": {
          const call = context.tools.get(event.data.id);
          if (call === undefined) return;
          call.input = isRecord(event.data.input) ? event.data.input : {};
          return yield* emitToolItem(
            context,
            turn,
            event.data.id,
            call,
            { status: "running" },
            createdAt,
            event,
          );
        }
        case "session.tool.progress": {
          const call = context.tools.get(event.data.id);
          if (call?.name === "todowrite")
            yield* emitPlan(context, turn, event.data.metadata, event);
          // A call that started a job names it: a shell's by its id, a subagent's by its session.
          const metadata = event.data.metadata;
          const job = isRecord(metadata) ? (metadata.shellID ?? metadata.sessionID) : undefined;
          if (typeof job === "string" && !context.jobs.has(job)) {
            context.jobs.set(job, { running: false, call: event.data.id, result: undefined });
          }
          return;
        }
        case "session.tool.success": {
          const call = context.tools.get(event.data.id);
          if (call === undefined) return;
          context.tools.delete(event.data.id);
          if (call.name === "todowrite") yield* emitPlan(context, turn, event.data.metadata, event);
          return yield* emitToolItem(
            context,
            turn,
            event.data.id,
            call,
            {
              status: "completed",
              output: toolOutput(event.data.content),
              attachments: toolAttachments(event.data.content),
              ended: openCodeToolEnd(event.data.metadata),
            },
            createdAt,
            event,
          );
        }
        case "session.tool.failed": {
          const call = context.tools.get(event.data.id);
          if (call === undefined) return;
          context.tools.delete(event.data.id);
          return yield* emitToolItem(
            context,
            turn,
            event.data.id,
            call,
            { status: "error", error: event.data.error.message },
            createdAt,
            event,
          );
        }
      }
    });

    const handleEvent = Effect.fn("handleEvent")(function* (
      context: OpenCodeSessionContext,
      event: OpenCodeEvent,
    ) {
      if (event.type === "server.connected") {
        yield* Deferred.succeed(context.firstConnection, undefined);
        return;
      }
      if (event.type === "session.created") {
        // A subagent's session: its asks and its steps are the thread's.
        const parent = event.data.parentID;
        if (parent !== undefined && context.relatedSessions.has(parent)) {
          context.relatedSessions.set(event.data.sessionID, parent);
        }
        return;
      }
      if (event.type === "model.updated") {
        context.models.clear();
        return;
      }
      if (event.type === "agent.updated") {
        context.planPaths = undefined;
        return;
      }
      const sessionId = openCodeEventSessionId(event);
      if (sessionId === undefined || !context.relatedSessions.has(sessionId)) return;
      const own = sessionId === context.openCodeSessionId;
      if (
        own &&
        event.type === "session.execution.started" &&
        context.activeTurn === undefined &&
        openCodeRunIsTurn(context.inbox.values())
      ) {
        yield* openSelfTurn(context, event);
      }
      const turn = context.activeTurn;
      yield* writeNativeEventBestEffort(context.session.threadId, {
        observedAt: yield* nowIso,
        event: {
          provider: PROVIDER,
          threadId: context.session.threadId,
          providerThreadId: context.openCodeSessionId,
          type: event.type,
          ...(turn ? { turnId: turn.turnId } : {}),
          ...(own ? {} : { childSessionId: sessionId }),
          payload: event,
        },
      });

      // Every step of the session and its subagents is billed, a subagent's that ran between turns
      // at the next turn's end; the turn's cost so far is told as its steps move it: one turn can
      // be a whole task run.
      context.turnUsage.observe(event);
      if (turn !== undefined) {
        const runningCost = context.turnUsage.running();
        if (runningCost) {
          yield* emit({
            ...(yield* buildEventBase({
              threadId: context.session.threadId,
              turnId: turn.turnId,
              raw: event,
            })),
            type: "turn.usage.updated",
            payload: {
              nativeThreadId: context.openCodeSessionId,
              nativeTurnId: turn.turnId,
              nativeCost: runningCost,
            },
          });
        }
      }

      switch (event.type) {
        case "permission.asked":
          return yield* onPermissionAsked(context, event.data, event);
        case "permission.replied": {
          const ask = context.pendingPermissions.get(event.data.requestID);
          if (ask === undefined) return;
          context.pendingPermissions.delete(ask.id);
          yield* emit({
            ...(yield* buildEventBase({
              threadId: context.session.threadId,
              turnId: turn?.turnId,
              requestId: ask.id,
              raw: event,
            })),
            type: "request.resolved",
            payload: {
              requestType: mapPermissionToRequestType(ask.action),
              decision: mapPermissionDecision(event.data.reply),
            },
          });
          return;
        }
        case "form.created":
          return yield* onFormCreated(context, event.data.form, event);
        case "form.replied":
        case "form.cancelled": {
          const form = context.pendingForms.get(event.data.id);
          if (form === undefined) return;
          context.pendingForms.delete(form.id);
          yield* emit({
            ...(yield* buildEventBase({
              threadId: context.session.threadId,
              turnId: turn?.turnId,
              requestId: form.id,
              raw: event,
            })),
            type: "user-input.resolved",
            payload: userInputResolution(
              event.type === "form.replied" ? { ...event.data.answer } : "cancelled",
            ),
          });
          return;
        }
        case "experimental.job.updated":
          return yield* onJobUpdated(context, turn, event.data.info, event);
      }
      // A subagent's own output stays inside its tool call's item.
      if (!own) return;
      yield* handleSessionEvent(context, turn, event);
      if (turn !== undefined) yield* handleTurnEvent(context, turn, event);
    });

    const startEventPump = Effect.fn("startEventPump")(function* (context: OpenCodeSessionContext) {
      // One AbortController per session scope: its finalizer cancels the
      // subscription's fetch so the iterator unwinds.
      // @effect-diagnostics-next-line abortControllerInEffect:off - aborted by a scope finalizer to cancel the client's event.subscribe fetch
      const eventsAbortController = new AbortController();
      yield* Stream.fromAsyncIterable(
        context.client.event.subscribe({ signal: eventsAbortController.signal }),
        (cause) =>
          new OpenCodeRuntimeError({
            operation: "event.subscribe",
            detail: openCodeRuntimeErrorDetail(cause),
            cause,
          }),
      ).pipe(
        Stream.runForEach((event) => handleEvent(context, event)),
        Effect.exit,
        Effect.flatMap((exit) =>
          Effect.gen(function* () {
            // The caller aborted the subscription or the session already stopped: a clean end.
            if (eventsAbortController.signal.aborted || (yield* Ref.get(context.stopped))) {
              return;
            }
            // The stream's end and the server's exit race to say it: either
            // way the person reads the same words; what ended it is the log's.
            yield* Effect.logWarning("opencode.event-stream.ended", {
              detail: Exit.isFailure(exit)
                ? openCodeRuntimeErrorDetail(Cause.squash(exit.cause))
                : "ended",
            });
            yield* emitUnexpectedExit(context, agentStoppedUnexpectedly(PROVIDER));
          }),
        ),
        Effect.forkIn(context.sessionScope),
      );

      if (!context.server.external && context.server.exitCode !== null) {
        yield* context.server.exitCode.pipe(
          Effect.flatMap((code) =>
            Effect.gen(function* () {
              if (yield* Ref.get(context.stopped)) {
                return;
              }
              yield* Effect.logWarning("opencode.server.exited", { code });
              yield* emitUnexpectedExit(context, agentStoppedUnexpectedly(PROVIDER));
            }),
          ),
          Effect.forkIn(context.sessionScope),
        );
      }
      // Scope finalizers run in reverse order. Abort the pending read before
      // interrupting the pump, whose iterator.return() waits for that read.
      yield* Scope.addFinalizer(
        context.sessionScope,
        Effect.sync(() => eventsAbortController.abort()),
      );
    });

    const startSession: OpenCodeAdapterShape["startSession"] = Effect.fn("startSession")(function* (
      input,
    ) {
      const directory = input.cwd ?? serverConfig.cwd;
      const resumeSessionId = parseOpenCodeResume(input.resumeCursor)?.sessionId;
      const existing = sessions.get(input.threadId);
      if (existing) {
        if (existing.session.status === "connecting" && !(yield* Ref.get(existing.stopped))) {
          return (yield* awaitOpenCodeContextReady(existing)).session;
        }
        yield* stopOpenCodeContext(existing);
        deleteContextIfCurrent(existing);
      }

      // Until the session is published below, its server is this start's alone. A start that
      // ends before then closes it: interrupted, too, which `Effect.exit` below never sees.
      const sessionScope = yield* Scope.make();
      let sessionScopeTransferred = false;
      yield* Effect.addFinalizer(() =>
        sessionScopeTransferred
          ? Effect.void
          : Scope.close(sessionScope, Exit.void).pipe(Effect.ignore),
      );
      const unread = unreadOf(input.threadId);
      yield* unread.none;
      const startedExit = yield* Effect.exit(
        Effect.gen(function* () {
          // A crewmate's thread: its tools served for this session, its gate in the person's place.
          const threadSetup = yield* openCodeThreadSetup(threadPolicies, {
            threadId: input.threadId,
            instanceId: boundInstanceId,
            cwd: directory,
          });
          const rules: ReadonlyArray<PermissionRule> = threadSetup
            ? threadSetup.permission
            : buildOpenCodePermissionRules(input.runtimeMode);
          // On a Mate, zcp hears which HQ message the thread's turn serves: the session's own server
          // passes its environment to zcp's local server (mateServing.ts) and to its shell, which names
          // the conversation with it.
          const serving =
            serverConfig.zerops === undefined
              ? undefined
              : {
                  ZCP_SERVING_FILE: servingFileOf(serverConfig.stateDir, input.threadId),
                  [THREAD_VARIABLE]: input.threadId,
                };
          // The runtime binds the server's lifetime to the scope provided below.
          const server = yield* openCodeRuntime.connectToOpenCodeServer({
            binaryPath: openCodeSettings.binaryPath,
            serverUrl: openCodeSettings.serverUrl,
            ...(openCodeSettings.serverPassword
              ? { serverPassword: openCodeSettings.serverPassword }
              : {}),
            ...(serving === undefined
              ? options?.environment
                ? { environment: options.environment }
                : {}
              : { environment: { ...(options?.environment ?? process.env), ...serving } }),
          });
          const client = openCodeRuntime.createOpenCodeClient({
            baseUrl: server.url,
            ...(server.serverPassword ? { serverPassword: server.serverPassword } : {}),
          });
          const toolsMcp = yield* openCodeThreadToolsMcp(threadSetup, threadPolicies, {
            threadId: input.threadId,
            instanceId: boundInstanceId,
          });
          if (toolsMcp) {
            yield* runOpenCodeSdk("mcp.add", (signal) =>
              client.mcp.add(
                { server: toolsMcp.name, ...openCodeLocation(directory), config: toolsMcp.config },
                { signal },
              ),
            );
          }
          // Resume: re-adopt the session the durable cursor names. Only a
          // confirmed miss starts fresh; any other failure propagates rather
          // than mask as a new empty session.
          const adopted: SessionInfo | undefined = resumeSessionId
            ? yield* runOpenCodeSdk("session.get", (signal) =>
                client.session.get({ sessionID: resumeSessionId }, { signal }),
              ).pipe(
                Effect.catchIf(
                  (cause) => openCodeErrorTag(cause) === "SessionNotFoundError",
                  () =>
                    Effect.logWarning(
                      `OpenCode session '${resumeSessionId}' no longer exists; starting a fresh session.`,
                    ).pipe(Effect.as(undefined)),
                ),
              )
            : undefined;
          let openCodeSession: SessionInfo;
          if (adopted) {
            // The thread moved (into a worktree, say): its session moves with it, history and all.
            if (
              !(yield* isSameOpenCodeDirectory(
                fileSystem,
                path,
                adopted.location.directory,
                directory,
              ))
            ) {
              yield* runOpenCodeSdk("session.move", (signal) =>
                client.session.move({ sessionID: adopted.id, directory }, { signal }),
              );
            }
            // Resume skips `session.create`, so the rules are set again: a runtime-mode change
            // would otherwise leave the session on its original permissions.
            yield* runOpenCodeSdk("session.update", (signal) =>
              client.session.update({ sessionID: adopted.id, permissions: rules }, { signal }),
            );
            openCodeSession = adopted;
          } else {
            const parsedModel = parseOpenCodeModelSlug(input.modelSelection?.model);
            openCodeSession = yield* runOpenCodeSdk("session.create", (signal) =>
              client.session.create(
                {
                  ...openCodeLocation(directory),
                  ...(input.title ? { title: input.title } : {}),
                  ...(parsedModel
                    ? { model: { id: parsedModel.modelID, providerID: parsedModel.providerID } }
                    : {}),
                  permissions: rules,
                },
                { signal },
              ),
            );
          }
          return { threadSetup, server, client, openCodeSession, rules };
        }).pipe(Effect.provideService(Scope.Scope, sessionScope)),
      );
      if (Exit.isFailure(startedExit)) {
        yield* Scope.close(sessionScope, Exit.void).pipe(Effect.ignore);
        return yield* toProcessError(input.threadId, Cause.squash(startedExit.cause));
      }
      const started = startedExit.value;

      const createdAt = yield* nowIso;
      const session: ProviderSession = {
        provider: PROVIDER,
        providerInstanceId: boundInstanceId,
        status: "connecting",
        // A crewmate asks before every call, whatever mode its thread names.
        runtimeMode: profiledRuntimeMode(started.threadSetup !== undefined, input.runtimeMode),
        cwd: directory,
        ...(input.modelSelection ? { model: input.modelSelection.model } : {}),
        threadId: input.threadId,
        // ProviderService persists this cursor and feeds it back into
        // `startSession` after the in-memory session is lost (reaper /
        // restart), so follow-ups continue the same conversation.
        resumeCursor: {
          schemaVersion: OPENCODE_RESUME_VERSION,
          sessionId: started.openCodeSession.id,
        },
        createdAt,
        updatedAt: createdAt,
      };
      const sessionModel = started.openCodeSession.model;

      let catalogSettled = () => {};
      const catalogReady = new Promise<void>((resolve) => {
        catalogSettled = resolve;
      });
      const context: OpenCodeSessionContext = {
        session,
        threadSetup: started.threadSetup,
        client: started.client,
        server: started.server,
        directory,
        openCodeSessionId: started.openCodeSession.id,
        relatedSessions: new Map([[started.openCodeSession.id, undefined]]),
        models: new Map(),
        catalogReady,
        planPaths: undefined,
        applied: {
          model:
            sessionModel === undefined
              ? undefined
              : `${sessionModel.providerID}/${sessionModel.id}#${sessionModel.variant ?? ""}`,
          agent: started.openCodeSession.agent,
          rules: permissionRulesKey(started.rules),
          instructions: undefined,
        },
        tools: new Map(),
        streamedText: new Map(),
        pendingPermissions: new Map(),
        pendingForms: new Map(),
        turnUsage: makeOpenCodeTurnUsage(),
        contextWindow: undefined,
        // A resumed session's total carries what it ran before, as Claude's
        // does across its resumes; a crew run counts a turn's spend as what
        // the total rose by.
        sessionCost: started.openCodeSession.cost,
        inbox: new Map(),
        unread,
        resultsTaken: false,
        jobs: new Map(),
        activeTurn: undefined,
        promptSemaphore: Semaphore.makeUnsafe(1),
        firstConnection: Deferred.makeUnsafe<void, ProviderAdapterRequestError>(),
        stopped: yield* Ref.make(false),
        sessionScope,
      };
      const raceWinner = sessions.get(input.threadId);
      if (raceWinner) {
        // Another start published first; this one's server goes.
        yield* stopOpenCodeContext(context);
        return (yield* awaitOpenCodeContextReady(raceWinner)).session;
      }
      sessions.set(input.threadId, context);
      sessionScopeTransferred = true;
      const cleanupStartingContext = stopOpenCodeContext(context).pipe(
        Effect.ensuring(Effect.sync(() => deleteContextIfCurrent(context))),
      );
      const connectionExit = yield* Effect.gen(function* () {
        yield* startEventPump(context);
        yield* Deferred.await(context.firstConnection).pipe(
          Effect.timeout("10 seconds"),
          Effect.mapError(
            (cause) =>
              new ProviderAdapterRequestError({
                provider: PROVIDER,
                method: "event.subscribe",
                detail: "OpenCode event stream did not connect within 10 seconds.",
                cause,
              }),
          ),
        );
      }).pipe(
        Effect.onInterrupt(() => cleanupStartingContext),
        Effect.exit,
      );
      if (Exit.isFailure(connectionExit)) {
        yield* cleanupStartingContext;
        return yield* Effect.failCause(connectionExit.cause);
      }
      yield* awaitOpenCodeContextReady(context);
      context.session = { ...context.session, status: "ready" };
      // Its directory's catalog loads from the session's first touch; reading the models waits for
      // it, and readies the first turn's.
      yield* loadOpenCodeModels(context.client, context.directory).pipe(
        Effect.timeout("10 seconds"),
        Effect.ignore,
        Effect.ensuring(Effect.sync(catalogSettled)),
        Effect.forkIn(context.sessionScope),
      );

      yield* emit({
        ...(yield* buildEventBase({ threadId: input.threadId })),
        type: "session.started",
        payload: {
          message: "OpenCode session started",
        },
      });
      yield* emit({
        ...(yield* buildEventBase({ threadId: input.threadId })),
        type: "thread.started",
        payload: {
          providerThreadId: started.openCodeSession.id,
        },
      });

      return context.session;
    }, Effect.scoped);

    /**
     * A session as the MCP tab's hook sees it: sessions on one server share its connections. Its
     * client is made anew on each read, so the thread it runs is its identity.
     */
    const openCodeMcpSession = (threadId: string, context: OpenCodeSessionContext) => ({
      id: mcpSessionId(threadId, context),
      runtime: openCodeMcpClient(context.client, context.directory, context.catalogReady),
      profiled: context.threadSetup !== undefined,
      shareKey: context.server,
    });

    /**
     * The model a turn names, as OpenCode lists it. OpenCode's steps report tokens only; the window
     * they fill is in its list, beside whether the model reads images and the variants it takes.
     */
    const modelOf = Effect.fn("modelOf")(
      function* (context: OpenCodeSessionContext, slug: string) {
        if (context.models.has(slug)) return context.models.get(slug);
        const listed = yield* loadOpenCodeModels(context.client, context.directory).pipe(
          Effect.timeout("10 seconds"),
        );
        context.models.clear();
        for (const model of listed) {
          context.models.set(`${model.providerID}/${model.id}`, model);
        }
        return context.models.get(slug);
      },
      Effect.orElseSucceed(() => undefined),
    );

    /** The plan agent's own edit paths, read at the first plan turn and again once agents change. */
    const planPathsOf = (context: OpenCodeSessionContext) =>
      context.planPaths !== undefined
        ? Effect.succeed(context.planPaths)
        : request("agent.list", (signal) =>
            context.client.agent.list(openCodeLocation(context.directory), { signal }),
          ).pipe(
            Effect.map((result) => {
              const paths = openCodePlanPaths(result.data.find((agent) => agent.id === "plan"));
              context.planPaths = paths;
              return paths;
            }),
            Effect.orElseSucceed((): ReadonlyArray<PermissionRule> => []),
          );

    /** Sets what the next prompt runs with, each part only where it changed. */
    const applySessionSettings = Effect.fn("applySessionSettings")(function* (
      context: OpenCodeSessionContext,
      wanted: {
        readonly model: {
          readonly id: string;
          readonly providerID: string;
          readonly variant?: string;
        };
        readonly agent: string;
        readonly rules: ReadonlyArray<PermissionRule>;
        readonly instructions: string;
      },
    ) {
      const sessionID = context.openCodeSessionId;
      const modelKey = `${wanted.model.providerID}/${wanted.model.id}#${wanted.model.variant ?? ""}`;
      if (context.applied.model !== modelKey) {
        yield* request("session.switchModel", (signal) =>
          context.client.session.switchModel({ sessionID, model: wanted.model }, { signal }),
        );
        context.applied.model = modelKey;
      }
      if (context.applied.agent !== wanted.agent) {
        yield* request("session.switchAgent", (signal) =>
          context.client.session.switchAgent({ sessionID, agent: wanted.agent }, { signal }),
        );
        context.applied.agent = wanted.agent;
      }
      const rulesKey = permissionRulesKey(wanted.rules);
      if (context.applied.rules !== rulesKey) {
        yield* request("session.update", (signal) =>
          context.client.session.update({ sessionID, permissions: wanted.rules }, { signal }),
        );
        context.applied.rules = rulesKey;
      }
      if (context.applied.instructions !== wanted.instructions) {
        // OpenCode adds each instruction entry to the session's system prompt.
        yield* request("session.instructions.entry.put", (signal) =>
          context.client.session.instructions.entry.put(
            { sessionID, key: MATE_INSTRUCTIONS_KEY, value: wanted.instructions },
            { signal },
          ),
        );
        context.applied.instructions = wanted.instructions;
      }
    });

    const sendTurn: OpenCodeAdapterShape["sendTurn"] = Effect.fn("sendTurn")(function* (input) {
      const context = yield* ensureSessionContext(sessions, input.threadId);
      yield* awaitOpenCodeContextReady(context);
      const turnProfile = yield* openCodeTurnProfile(
        threadPolicies,
        { threadId: input.threadId, instanceId: boundInstanceId },
        input.modelSelection ??
          (context.session.model
            ? { instanceId: boundInstanceId, model: context.session.model }
            : undefined),
      );
      const modelSelection = turnProfile.modelSelection;
      const persona = turnProfile.profiled ? undefined : yield* readPersona;
      if (modelSelection !== undefined && modelSelection.instanceId !== boundInstanceId) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "sendTurn",
          issue: `OpenCode model selection is bound to instance '${modelSelection.instanceId}', expected '${boundInstanceId}'.`,
        });
      }
      const parsedModel = parseOpenCodeModelSlug(modelSelection?.model);
      if (!parsedModel) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "sendTurn",
          issue: "OpenCode model selection must use the 'provider/model' format.",
        });
      }
      const slug = `${parsedModel.providerID}/${parsedModel.modelID}`;
      const model = yield* modelOf(context, slug);

      const text = input.input?.trim() ?? "";
      // Every attachment it takes as a file must be there before the turn
      // opens: OpenCode fails a missing one mid-turn. Said plainly, before any turn.
      const attachments = withoutPictureOriginals(input.input ?? "", input.attachments ?? []);
      yield* Effect.forEach(
        openCodeFileAttachments(attachments),
        (attachment) =>
          Effect.gen(function* () {
            const attachmentPath = resolveAttachmentPath({
              attachmentsDir: serverConfig.attachmentsDir,
              attachment,
            });
            const readable =
              attachmentPath !== null &&
              (yield* fileSystem.exists(attachmentPath).pipe(Effect.orElseSucceed(() => false)));
            if (!readable) {
              return yield* new ProviderAdapterRequestError({
                provider: PROVIDER,
                method: "session.prompt",
                detail:
                  attachment.type === "image"
                    ? ATTACHED_PICTURE_UNREADABLE
                    : ATTACHED_FILE_UNREADABLE,
                cause: attachmentPath ?? `Invalid attachment id '${attachment.id}'.`,
              });
            }
          }),
        { discard: true },
      );
      const files = toOpenCodeFiles({
        attachments,
        resolveAttachmentPath: (attachment) =>
          resolveAttachmentPath({
            attachmentsDir: serverConfig.attachmentsDir,
            attachment,
          }),
      });
      if (text.length === 0 && files.length === 0) {
        return yield* new ProviderAdapterValidationError({
          provider: PROVIDER,
          operation: "sendTurn",
          issue: "OpenCode turns require text input or at least one attachment.",
        });
      }

      // A variant the model does not list fails the run: only a listed one is sent.
      const variant = getModelSelectionStringOptionValue(modelSelection, "variant");
      const listedVariant =
        variant !== undefined && model?.variants.some((entry) => entry.id === variant)
          ? variant
          : undefined;
      const agent =
        getModelSelectionStringOptionValue(modelSelection, "agent") ??
        (input.interactionMode === "plan" ? "plan" : "build");
      const rules: ReadonlyArray<PermissionRule> = context.threadSetup
        ? context.threadSetup.permission
        : buildOpenCodePermissionRules(
            context.session.runtimeMode,
            agent === "plan" ? { planPaths: yield* planPathsOf(context) } : undefined,
          );
      const instructions = [
        buildRuntimeInstructions({
          harness: "OpenCode",
          model: slug,
          imageInput: model === undefined ? undefined : openCodeModelReadsImages(model),
          person: !turnProfile.profiled,
        }),
        persona,
        turnProfile.instructions,
      ]
        .filter(Boolean)
        .join("\n\n");

      return yield* context.promptSemaphore.withPermit(
        Effect.gen(function* () {
          if (sessions.get(input.threadId) !== context || (yield* Ref.get(context.stopped))) {
            return yield* new ProviderAdapterSessionClosedError({
              provider: PROVIDER,
              threadId: input.threadId,
            });
          }
          yield* applySessionSettings(context, {
            model: {
              id: parsedModel.modelID,
              providerID: parsedModel.providerID,
              ...(listedVariant ? { variant: listedVariant } : {}),
            },
            agent,
            rules,
            instructions,
          });
          const compacting = isCompactTurn(input);
          const commandMatch =
            context.activeTurn === undefined && !compacting
              ? text.match(/^\/([^\s/]+)(?:\s+([\s\S]*))?$/)
              : null;
          const nativeCommand = commandMatch
            ? (yield* loadOpenCodeCommands(context.client, context.directory).pipe(
                Effect.timeout("10 seconds"),
                Effect.orElseSucceed(() => []),
              )).find((command) => command.name === commandMatch[1])
            : undefined;
          const promptId = yield* makeOpenCodeMessageId();
          const freshTurnId = TurnId.make(`opencode-turn-${yield* randomUUIDv4}`);
          const updatedAt = yield* nowIso;
          // A send while a turn runs is a steer: OpenCode hands it to the running execution, or
          // starts the next one with it, in the same turn. Read with no yield before the turn is
          // set: a run OpenCode started by itself meanwhile is the turn this send joins.
          const steering = context.activeTurn;
          const turn = steering ?? newOpenCodeTurn(freshTurnId);
          // Its receipts may come before the send answers: the turn waits on them from here.
          turn.submitting += 1;
          if (nativeCommand) turn.commandPending = true;
          else turn.undelivered.add(promptId);
          if (steering !== undefined && !nativeCommand && input.messageId !== undefined)
            context.unread.sent(promptId, input.messageId);
          if (steering === undefined) {
            context.activeTurn = turn;
            const { lastError: _previous, ...rest } = context.session;
            context.session = {
              ...rest,
              status: "running",
              activeTurnId: turn.turnId,
              model: modelSelection?.model ?? context.session.model,
              updatedAt,
            };
            yield* emit({
              ...(yield* buildEventBase({ threadId: input.threadId, turnId: turn.turnId })),
              type: "turn.started",
              payload: {
                model: slug,
                ...(listedVariant ? { effort: listedVariant } : {}),
              },
            });
          }

          const submitted = yield* Effect.exit(
            nativeCommand
              ? // Command templates stay in OpenCode, which expands arguments and runs MCP prompts.
                request("session.command", (signal) =>
                  context.client.session.command(
                    {
                      sessionID: context.openCodeSessionId,
                      name: nativeCommand.name,
                      text: commandMatch?.[2] ?? "",
                      files,
                    },
                    { signal },
                  ),
                )
              : compacting
                ? // OpenCode reads no slash command in a prompt. Its compaction waits in the inbox
                  // as a prompt does, runs at the next boundary and ends with its execution.
                  request("session.compact", (signal) =>
                    context.client.session.compact(
                      { sessionID: context.openCodeSessionId, id: promptId },
                      { signal },
                    ),
                  )
                : request("session.prompt", (signal) =>
                    context.client.session.prompt(
                      {
                        sessionID: context.openCodeSessionId,
                        id: promptId,
                        text,
                        files,
                        ...(steering ? { delivery: "steer" as const } : {}),
                      },
                      { signal },
                    ),
                  ),
          );
          turn.submitting -= 1;
          if (Exit.isFailure(submitted)) {
            turn.commandPending = false;
            turn.undelivered.delete(promptId);
            yield* context.unread.gone(promptId);
            if (steering !== undefined) {
              yield* settleTurn(context, turn);
              return yield* Effect.failCause(submitted.cause);
            }
            // A failed send ends the turn it opened, failed: the send's failure is that turn's.
            const failure = Cause.squash(submitted.cause);
            const detail = isProviderAdapterRequestError(failure)
              ? failure.detail
              : openCodeRuntimeErrorDetail(failure);
            turn.failure = { message: detail, usageLimited: false };
            yield* settleTurn(context, turn);
            return yield* new ProviderAdapterTurnEndedError({
              provider: PROVIDER,
              threadId: input.threadId,
              turnId: turn.turnId,
              detail,
              cause: failure,
            });
          }
          if (turn.interruptRequested && !nativeCommand) {
            // Stopped while it was being sent: it must not run on its own.
            turn.undelivered.delete(promptId);
            yield* request("session.inbox.cancel", (signal) =>
              context.client.session.inbox.cancel(
                { sessionID: context.openCodeSessionId, inboxID: promptId },
                { signal },
              ),
            ).pipe(Effect.ignore);
          }
          yield* settleTurn(context, turn);
          return {
            threadId: input.threadId,
            turnId: turn.turnId,
            // Re-surface the durable cursor on every turn so the persisted
            // binding is refreshed alongside last-seen/runtime state.
            ...(context.session.resumeCursor !== undefined
              ? { resumeCursor: context.session.resumeCursor }
              : {}),
          };
        }),
      );
    });

    const interruptTurn: OpenCodeAdapterShape["interruptTurn"] = Effect.fn("interruptTurn")(
      function* (threadId, turnId) {
        const context = yield* ensureSessionContext(sessions, threadId);
        const turn = context.activeTurn;
        if (turn === undefined || (turnId !== undefined && turn.turnId !== turnId)) {
          return;
        }
        if (!turn.interruptRequested) {
          turn.interruptRequested = true;
          // Its prompts still queued would start an execution of their own.
          yield* Effect.forEach(
            [...turn.undelivered],
            (inboxID) =>
              request("session.inbox.cancel", (signal) =>
                context.client.session.inbox.cancel(
                  { sessionID: context.openCodeSessionId, inboxID },
                  { signal },
                ),
              ).pipe(Effect.ignore),
            { discard: true },
          );
          const interrupted = yield* request("session.interrupt", (signal) =>
            context.client.session.interrupt({ sessionID: context.openCodeSessionId }, { signal }),
          ).pipe(
            Effect.tapError(() =>
              Effect.sync(() => {
                turn.interruptRequested = false;
              }),
            ),
          );
          // Nothing ran: nothing will say it stopped.
          if (!interrupted.interrupted) turn.running = false;
          yield* settleTurn(context, turn);
        }
        // OpenCode answers before the run has stopped; the execution's end is the receipt.
        yield* Deferred.await(turn.ended).pipe(
          Effect.timeoutOrElse({ duration: "10 seconds", orElse: () => endTurn(context, turn) }),
        );
      },
    );

    // Not `quiet`: OpenCode tells the agent its job was cancelled, so it waits on it no longer.
    // Who cancelled it is ours to say; a stop goes on without it.
    const stopTask: NonNullable<OpenCodeAdapterShape["stopTask"]> = Effect.fn("stopTask")(
      function* (threadId, taskId) {
        const context = yield* ensureSessionContext(sessions, threadId);
        const job = context.jobs.get(taskId)?.info;
        if (job !== undefined) {
          yield* request("session.synthetic", (signal) =>
            context.client.session.synthetic(openCodeStoppedWord(job), { signal }),
          ).pipe(
            Effect.catch((cause) =>
              Effect.logWarning("OpenCode did not take the word that a job was stopped.", {
                cause,
              }),
            ),
          );
        }
        yield* request("experimental.job.cancel", (signal) =>
          context.client.experimental.job.cancel({ id: taskId }, { signal }),
        );
      },
    );

    const respondToRequest: OpenCodeAdapterShape["respondToRequest"] = Effect.fn(
      "respondToRequest",
    )(function* (threadId, requestId, decision) {
      const context = yield* ensureSessionContext(sessions, threadId);
      const ask = context.pendingPermissions.get(requestId);
      if (!ask) {
        return yield* new ProviderAdapterRequestError({
          provider: PROVIDER,
          method: "permission.reply",
          detail: `Unknown pending permission request: ${requestId}`,
        });
      }
      const reply = toOpenCodePermissionReply(decision);
      // A decline says why, so the model carries on; a cancel stops the run.
      yield* replyPermission(
        context,
        ask,
        reply,
        decision === "decline" ? declinedNote(ask.action, ask.resources) : undefined,
      );
      if (!context.pendingPermissions.delete(requestId)) return;
      yield* emit({
        ...(yield* buildEventBase({
          threadId,
          turnId: context.activeTurn?.turnId,
          requestId,
        })),
        type: "request.resolved",
        payload: {
          requestType: mapPermissionToRequestType(ask.action),
          decision: mapPermissionDecision(reply),
        },
      });
    });

    const respondToUserInput: OpenCodeAdapterShape["respondToUserInput"] = Effect.fn(
      "respondToUserInput",
    )(function* (threadId, requestId, answers) {
      const context = yield* ensureSessionContext(sessions, threadId);
      const form = context.pendingForms.get(requestId);
      if (!form) {
        return yield* new ProviderAdapterRequestError({
          provider: PROVIDER,
          method: "form.reply",
          detail: `Unknown pending user-input request: ${requestId}`,
        });
      }
      const answer = toOpenCodeFormAnswer(form, answers);
      yield* request("form.reply", (signal) =>
        context.client.session.form.reply(
          { sessionID: form.sessionID, formID: form.id, answer },
          { signal },
        ),
      );
      if (!context.pendingForms.delete(requestId)) return;
      yield* emit({
        ...(yield* buildEventBase({
          threadId,
          turnId: context.activeTurn?.turnId,
          requestId,
        })),
        type: "user-input.resolved",
        payload: userInputResolution(answer),
      });
    });

    const stopSession: OpenCodeAdapterShape["stopSession"] = Effect.fn("stopSession")(
      function* (threadId) {
        const context = sessions.get(threadId);
        if (!context) {
          return yield* new ProviderAdapterSessionNotFoundError({
            provider: PROVIDER,
            threadId,
          });
        }
        const stopped = yield* stopOpenCodeContext(context);
        deleteContextIfCurrent(context);
        if (!stopped) {
          return;
        }
        yield* emit({
          ...(yield* buildEventBase({ threadId })),
          type: "session.exited",
          payload: {
            reason: "Session stopped.",
            recoverable: false,
            exitKind: "graceful",
          },
        });
      },
    );

    const listSessions: OpenCodeAdapterShape["listSessions"] = () =>
      Effect.sync(() => [...sessions.values()].map((context) => context.session));

    const hasSession: OpenCodeAdapterShape["hasSession"] = (threadId) =>
      Effect.sync(() => sessions.has(threadId));

    const readThread: OpenCodeAdapterShape["readThread"] = Effect.fn("readThread")(
      function* (threadId) {
        const context = yield* ensureSessionContext(sessions, threadId);
        const turns: Array<{ readonly id: TurnId; readonly items: ReadonlyArray<unknown> }> = [];
        let cursor: string | undefined;
        do {
          const page = yield* request("message.list", (signal) =>
            context.client.message.list(
              {
                sessionID: context.openCodeSessionId,
                type: "assistant",
                order: "asc",
                limit: 200,
                ...(cursor === undefined ? {} : { cursor }),
              },
              { signal },
            ),
          );
          for (const message of page.data) {
            turns.push({ id: TurnId.make(message.id), items: [message] });
          }
          cursor = page.cursor.next ?? undefined;
        } while (cursor !== undefined);
        return { threadId, turns };
      },
    );

    const stopAll: OpenCodeAdapterShape["stopAll"] = () =>
      Effect.gen(function* () {
        const contexts = [...sessions.values()];
        sessions.clear();
        yield* Effect.forEach(
          contexts,
          (context) => Effect.ignoreCause(stopOpenCodeContext(context)),
          { concurrency: "unbounded", discard: true },
        );
      });

    return {
      provider: PROVIDER,
      capabilities: {
        sessionModelSwitch: "in-session",
        // spi/openCodeThreadProfile.ts: every tool asks and the gate answers.
        threadProfile: { tools: true, platformTools: true },
      },
      startSession,
      sendTurn,
      interruptTurn,
      stopTask,
      respondToRequest,
      respondToUserInput,
      stopSession,
      listSessions,
      hasSession,
      readThread,
      stopAll,
      mcp: openCodeMcpControl({
        get: (threadId) => {
          const context = sessions.get(threadId);
          return context === undefined ? undefined : openCodeMcpSession(threadId, context);
        },
        all: () =>
          [...sessions.entries()].map(([threadId, context]) =>
            openCodeMcpSession(threadId, context),
          ),
      }),
      get streamEvents() {
        return Stream.fromQueue(runtimeEvents);
      },
    } satisfies OpenCodeAdapterShape;
  });
}
