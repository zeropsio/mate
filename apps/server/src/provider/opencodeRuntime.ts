import * as NodeURL from "node:url";

import { randomBytes } from "@noble/hashes/utils";
import {
  ClientError,
  OpenCode,
  type AgentInfo,
  type CommandInfo,
  type FormInfo,
  type ModelInfo,
  type OpenCodeClient,
  type PermissionRule,
  type PermissionRuleset,
  type ProviderInfo,
  type SkillInfo,
} from "@opencode/client";
import type {
  ChatAttachment,
  ProviderApprovalDecision,
  ProviderApprovalOption,
  RuntimeMode,
  UserInputQuestion,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as P from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as Scope from "effect/Scope";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { isWindowsCommandNotFound } from "../processRunner.ts";
import { ZCP_READ_ONLY_TOOLS } from "../zcpReadOnlyTools.ts";
import { collectStreamAsString } from "./providerSnapshot.ts";
import * as NetService from "@t3tools/shared/Net";
import { HostProcessPlatform } from "@t3tools/shared/hostProcess";
import { compareSemverVersions, parseSemver } from "@t3tools/shared/semver";
import { resolveSpawnCommand } from "@t3tools/shared/shell";
const encodeUnknownJsonStringExit = Schema.encodeUnknownExit(Schema.fromJsonString(Schema.Unknown));
const decodeUnknownJsonStringExit = Schema.decodeUnknownExit(Schema.fromJsonString(Schema.Unknown));
const OPENCODE_EMPTY_CONFIG_CONTENT = "{}";

/** OpenCode 2's server API (`/api/*`, `@opencode/client`); OpenCode 1 servers answer none of it. */
export const MINIMUM_OPENCODE_VERSION = "2.6.0";
const OPENCODE_INFO_TIMEOUT = "5 seconds";

function resolveOpenCodeConfigContent(
  inputEnvironment: Readonly<Record<string, string | undefined>> | undefined,
): string {
  return (
    inputEnvironment?.OPENCODE_CONFIG_CONTENT ??
    process.env.OPENCODE_CONFIG_CONTENT ??
    OPENCODE_EMPTY_CONFIG_CONTENT
  );
}

const isJsonObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The environment for an instance's shared status, title and skills server: its config content
 * with zcp's MCP server `zerops` (registered by `zcp init` in the global opencode.json) turned
 * off, so no inventory read starts a throwaway `zcp serve`. OpenCode 2 replaces a server's whole
 * entry from a higher layer and ignores one without a `type`, so the entry is a complete one that
 * never connects. Every other key and MCP server stays; content that is not a JSON object passes
 * unchanged, for OpenCode to refuse as it would anyway.
 */
export function withZeropsMcpServerOff(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const content = resolveOpenCodeConfigContent(environment);
  const decoded = decodeUnknownJsonStringExit(content);
  if (Exit.isFailure(decoded) || !isJsonObject(decoded.value)) {
    return { ...environment, OPENCODE_CONFIG_CONTENT: content };
  }
  const config = decoded.value;
  const mcp = isJsonObject(config.mcp) ? config.mcp : {};
  const servers = isJsonObject(mcp.servers) ? mcp.servers : {};
  return {
    ...environment,
    OPENCODE_CONFIG_CONTENT: JSON.stringify({
      ...config,
      mcp: {
        ...mcp,
        servers: { ...servers, zerops: { type: "local", command: ["true"], disabled: true } },
      },
    }),
  };
}

/**
 * A password for a server Mate starts: OpenCode 2 never serves without one (it makes one up and
 * prints it), so each owned server gets its own unless settings name one.
 */
const generateOpenCodeServerPassword = () => Hex.encode(randomBytes(24));

const DEFAULT_OPENCODE_SERVER_TIMEOUT_MS = 30_000;
const DEFAULT_HOSTNAME = "127.0.0.1";
const OPENCODE_SERVER_STARTUP_MAX_OUTPUT_CHARS = 64 * 1024;
export interface OpenCodeServerProcess {
  readonly url: string;
  readonly serverPassword: string;
  readonly version: string;
  readonly isRunning: Effect.Effect<boolean>;
  readonly exitCode: Effect.Effect<number, never>;
}

export interface OpenCodeServerConnection {
  readonly url: string;
  readonly serverPassword?: string;
  readonly version: string;
  readonly exitCode: Effect.Effect<number, never> | null;
  readonly external: boolean;
}

const OPENCODE_RUNTIME_ERROR_TAG = "OpenCodeRuntimeError";
export class OpenCodeRuntimeError extends Data.TaggedError(OPENCODE_RUNTIME_ERROR_TAG)<{
  readonly operation: string;
  readonly cause?: unknown;
  readonly detail: string;
}> {
  static readonly is = (u: unknown): u is OpenCodeRuntimeError =>
    P.isTagged(u, OPENCODE_RUNTIME_ERROR_TAG);
}

function encodeJsonStringForDiagnostics(input: unknown): string | undefined {
  const result = encodeUnknownJsonStringExit(input);
  return Exit.isSuccess(result) ? result.value : undefined;
}

/**
 * The `_tag` of an error the OpenCode server declared (`SessionNotFoundError`,
 * `UnauthorizedError`, …); the client throws each as an `Error` carrying it.
 */
export function openCodeErrorTag(error: unknown): string | undefined {
  const cause = OpenCodeRuntimeError.is(error) ? error.cause : error;
  return isJsonObject(cause) && typeof cause._tag === "string" ? cause._tag : undefined;
}

export function openCodeRuntimeErrorDetail(cause: unknown): string {
  if (OpenCodeRuntimeError.is(cause)) return cause.detail;
  if (cause instanceof Error && cause.message.trim().length > 0) return cause.message.trim();
  return encodeJsonStringForDiagnostics(cause) ?? String(cause);
}

export const runOpenCodeSdk = <A>(
  operation: string,
  fn: (signal: AbortSignal) => Promise<A>,
): Effect.Effect<A, OpenCodeRuntimeError> =>
  Effect.tryPromise({
    try: fn,
    catch: (cause) =>
      new OpenCodeRuntimeError({ operation, detail: openCodeRuntimeErrorDetail(cause), cause }),
  }).pipe(Effect.withSpan(`opencode.${operation}`));

const versionRequirement = `Zerops Mate requires OpenCode v${MINIMUM_OPENCODE_VERSION} or newer.`;

export const verifyOpenCodeServerVersion = Effect.fn("verifyOpenCodeServerVersion")(function* (
  client: OpenCodeClient,
) {
  const infoOption = yield* runOpenCodeSdk("server.info", (signal) =>
    client.server.info({ signal }),
  ).pipe(
    Effect.timeoutOption(OPENCODE_INFO_TIMEOUT),
    Effect.mapError((error) => {
      if (openCodeErrorTag(error) === "UnauthorizedError") {
        return new OpenCodeRuntimeError({
          operation: "server.info",
          detail: "The OpenCode server rejected the server password.",
          cause: error,
        });
      }
      // An OpenCode 1 server answers `/api/info` with its web app or a 404.
      return error.cause instanceof ClientError && error.cause.reason !== "Transport"
        ? new OpenCodeRuntimeError({
            operation: "server.info",
            detail: `The server did not answer as OpenCode 2 (${error.detail}). ${versionRequirement}`,
            cause: error,
          })
        : error;
    }),
  );
  if (Option.isNone(infoOption)) {
    return yield* new OpenCodeRuntimeError({
      operation: "server.info",
      detail: "Timed out while checking the OpenCode server version.",
    });
  }
  const version = infoOption.value.version;
  if (parseSemver(version) === null) {
    return yield* new OpenCodeRuntimeError({
      operation: "server.info",
      detail: `OpenCode server returned an invalid version. ${versionRequirement}`,
    });
  }
  if (compareSemverVersions(version, MINIMUM_OPENCODE_VERSION) < 0) {
    return yield* new OpenCodeRuntimeError({
      operation: "server.info",
      detail: `OpenCode v${version} is too old. Upgrade to v${MINIMUM_OPENCODE_VERSION} or newer.`,
    });
  }
  return version;
});

export interface OpenCodeCommandResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly code: number;
}

/** What a server offers in one directory: its models of every active provider, and the rest. */
export interface OpenCodeInventory {
  readonly models: ReadonlyArray<ModelInfo>;
  readonly providers: ReadonlyArray<ProviderInfo>;
  readonly agents: ReadonlyArray<AgentInfo>;
  readonly skills: ReadonlyArray<SkillInfo>;
  readonly commands: ReadonlyArray<CommandInfo>;
}

/** The directory every OpenCode 2 list and session is read in. */
export const openCodeLocation = (directory: string) => ({ location: { directory } });

/** Command templates stay in OpenCode, which expands arguments and runs MCP prompts. */
export const loadOpenCodeCommands = (client: OpenCodeClient, directory: string) =>
  runOpenCodeSdk("command.list", (signal) =>
    client.command.list(openCodeLocation(directory), { signal }),
  ).pipe(Effect.map((result): ReadonlyArray<CommandInfo> => result.data));

export const loadOpenCodeSkills = (client: OpenCodeClient, directory: string) =>
  runOpenCodeSdk("skill.list", (signal) =>
    client.skill.list(openCodeLocation(directory), { signal }),
  ).pipe(Effect.map((result): ReadonlyArray<SkillInfo> => result.data));

/**
 * The chat models OpenCode lists for a directory, once it has loaded the directory. A directory it
 * has not read before lists nothing (no model, agent, command or skill) while its catalog loads in
 * the background, and `model.updated` says when that is done: an empty list is read once more
 * after it. Callers bound the wait.
 */
export const loadOpenCodeModels = (client: OpenCodeClient, directory: string) =>
  Effect.gen(function* () {
    const read = runOpenCodeSdk("model.list", (signal) =>
      client.model.list({ ...openCodeLocation(directory), types: ["chat"] }, { signal }),
    ).pipe(Effect.map((result): ReadonlyArray<ModelInfo> => result.data));
    const connected = yield* Deferred.make<void>();
    const loaded = yield* Deferred.make<void>();
    // @effect-diagnostics-next-line abortControllerInEffect:off - aborted by the scope's finalizer to end the client's event.subscribe fetch
    const subscription = new AbortController();
    yield* Effect.addFinalizer(() => Effect.sync(() => subscription.abort()));
    // Subscribed before the first read, so a load that ends between the two is not missed. A
    // subscription that fails lets the reads go on unwaited.
    yield* Stream.fromAsyncIterable(
      client.event.subscribe({ types: ["model.updated"], signal: subscription.signal }),
      (cause) => cause,
    ).pipe(
      Stream.runForEach((event) =>
        Deferred.succeed(event.type === "server.connected" ? connected : loaded, undefined),
      ),
      Effect.ignore,
      Effect.ensuring(
        Effect.andThen(Deferred.succeed(connected, undefined), Deferred.succeed(loaded, undefined)),
      ),
      Effect.forkScoped,
    );
    yield* Deferred.await(connected);
    const models = yield* read;
    if (models.length > 0) return models;
    yield* Deferred.await(loaded);
    return yield* read;
  }).pipe(Effect.scoped);

export const loadOpenCodeInventory = (
  client: OpenCodeClient,
  directory: string,
): Effect.Effect<OpenCodeInventory, OpenCodeRuntimeError> =>
  Effect.flatMap(loadOpenCodeModels(client, directory), (models) =>
    Effect.all(
      {
        models: Effect.succeed(models),
        // The rest enrich the snapshot; the models alone are the inventory.
        providers: runOpenCodeSdk("provider.list", (signal) =>
          client.provider.list(openCodeLocation(directory), { signal }),
        ).pipe(
          Effect.map((result): ReadonlyArray<ProviderInfo> => result.data),
          Effect.orElseSucceed((): ReadonlyArray<ProviderInfo> => []),
        ),
        agents: runOpenCodeSdk("agent.list", (signal) =>
          client.agent.list(openCodeLocation(directory), { signal }),
        ).pipe(
          Effect.map((result): ReadonlyArray<AgentInfo> => result.data),
          Effect.orElseSucceed((): ReadonlyArray<AgentInfo> => []),
        ),
        skills: loadOpenCodeSkills(client, directory).pipe(
          Effect.orElseSucceed((): ReadonlyArray<SkillInfo> => []),
        ),
        commands: loadOpenCodeCommands(client, directory).pipe(
          Effect.orElseSucceed((): ReadonlyArray<CommandInfo> => []),
        ),
      },
      { concurrency: "unbounded" },
    ),
  );

export interface ParsedOpenCodeModelSlug {
  readonly providerID: string;
  readonly modelID: string;
}

export interface OpenCodeRuntimeShape {
  /**
   * Spawns a local OpenCode server process. Its lifetime is bound to the caller's
   * `Scope.Scope` — the child is killed automatically when that scope closes.
   * Consumers that want a long-lived server must create and hold a scope explicitly
   * (see {@link Scope.make}) and close it when done.
   */
  readonly startOpenCodeServerProcess: (input: {
    readonly binaryPath: string;
    readonly serverPassword?: string;
    readonly environment?: NodeJS.ProcessEnv;
    readonly port?: number;
    readonly hostname?: string;
    readonly timeoutMs?: number;
  }) => Effect.Effect<OpenCodeServerProcess, OpenCodeRuntimeError, Scope.Scope>;
  /**
   * Returns a handle to either an externally-managed OpenCode server (when
   * `serverUrl` is provided — no lifetime is attached to the caller's scope) or a
   * freshly spawned local server whose lifetime is bound to the caller's scope.
   */
  readonly connectToOpenCodeServer: (input: {
    readonly binaryPath: string;
    readonly serverUrl?: string | null;
    readonly serverPassword?: string;
    readonly environment?: NodeJS.ProcessEnv;
    readonly port?: number;
    readonly hostname?: string;
    readonly timeoutMs?: number;
  }) => Effect.Effect<OpenCodeServerConnection, OpenCodeRuntimeError, Scope.Scope>;
  readonly runOpenCodeCommand: (input: {
    readonly binaryPath: string;
    readonly args: ReadonlyArray<string>;
    readonly environment?: NodeJS.ProcessEnv;
    readonly cwd?: string;
    readonly maxOutputBytes?: number;
  }) => Effect.Effect<OpenCodeCommandResult, OpenCodeRuntimeError>;
  readonly createOpenCodeClient: (input: {
    readonly baseUrl: string;
    readonly serverPassword?: string;
  }) => OpenCodeClient;
}

function parseServerUrlFromOutput(output: string): string | null {
  for (const line of output.split("\n")) {
    const match = line.match(/server listening on\s+(https?:\/\/[^\s]+)/i);
    if (match?.[1]) return match[1];
  }
  return null;
}

export function parseOpenCodeModelSlug(
  slug: string | null | undefined,
): ParsedOpenCodeModelSlug | null {
  if (typeof slug !== "string") {
    return null;
  }

  const trimmed = slug.trim();
  const separator = trimmed.indexOf("/");
  if (separator <= 0 || separator === trimmed.length - 1) {
    return null;
  }

  return {
    providerID: trimmed.slice(0, separator),
    modelID: trimmed.slice(separator + 1),
  };
}

/**
 * Attachments OpenCode can hand to a model as a native file. Anything else
 * (ZIP, binaries, image formats like BMP/AVIF/SVG that model APIs reject, or
 * files over the direct-attachment size limit) would make the turn fail before
 * it starts, so those ride only as the file path ProviderService puts in the
 * prompt.
 */
const OPENCODE_NATIVE_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const OPENCODE_NATIVE_FILE_PART_MAX_BYTES = 20 * 1024 * 1024;

function isOpenCodeNativeFilePart(input: {
  readonly mimeType: string;
  readonly sizeBytes: number;
}): boolean {
  if (input.sizeBytes > OPENCODE_NATIVE_FILE_PART_MAX_BYTES) {
    return false;
  }
  const normalized = input.mimeType.trim().toLowerCase();
  return (
    OPENCODE_NATIVE_IMAGE_MIMES.has(normalized) ||
    normalized.startsWith("text/") ||
    normalized === "application/pdf"
  );
}

/** The attachments OpenCode takes as files: images, text and PDFs, never pasted text. */
export function openCodeFileAttachments(
  attachments: ReadonlyArray<ChatAttachment> | undefined,
): Array<ChatAttachment> {
  return (attachments ?? []).filter(
    (attachment) =>
      !(
        attachment.type === "file" &&
        "source" in attachment &&
        attachment.source?._tag === "pasted-text"
      ) && isOpenCodeNativeFilePart(attachment),
  );
}

/**
 * Whether a model OpenCode lists reads images: OpenCode swaps every image for
 * an error when its `capabilities.input` leaves them out. Unstated reads as yes.
 */
export function openCodeModelReadsImages(model: {
  readonly capabilities?: { readonly input?: ReadonlyArray<string> };
}): boolean {
  const input = model.capabilities?.input;
  return input === undefined || input.includes("image");
}

/** A prompt's files: OpenCode reads each from its `file://` URI. */
export function toOpenCodeFiles(input: {
  readonly attachments: ReadonlyArray<ChatAttachment> | undefined;
  readonly resolveAttachmentPath: (attachment: ChatAttachment) => string | null;
}): Array<{ readonly uri: string; readonly name: string }> {
  return openCodeFileAttachments(input.attachments).flatMap((attachment) => {
    const attachmentPath = input.resolveAttachmentPath(attachment);
    return attachmentPath
      ? [{ uri: NodeURL.pathToFileURL(attachmentPath).href, name: attachment.name }]
      : [];
  });
}

const rule = (action: string, resource: string, effect: PermissionRule["effect"]) => ({
  action,
  resource,
  effect,
});

/**
 * A session's rules for a runtime mode. OpenCode appends session rules after
 * its agent's and the last match wins, so plan mode's edit deny (and the plan
 * agent's own allowed paths, `planPaths`) go last, in every mode.
 */
export function buildOpenCodePermissionRules(
  runtimeMode: RuntimeMode,
  plan?: { readonly planPaths: ReadonlyArray<PermissionRule> },
): PermissionRuleset {
  const planRules = plan === undefined ? [] : [rule("edit", "*", "deny"), ...plan.planPaths];
  if (runtimeMode === "full-access") {
    return [rule("*", "*", "allow"), ...planRules];
  }

  // "Auto-accept edits" is documented as "auto-approve edits, ask before other
  // actions", so prompting for every edit ignores the mode the user picked.
  // "auto" is left asking on purpose: the docs say providers without an AI
  // reviewer, OpenCode among them, fall back to Supervised for that mode.
  const editEffect = runtimeMode === "auto-accept-edits" ? "allow" : "ask";

  // Every action asks but reads, searches, skills and questions; environment
  // files keep OpenCode's own approval.
  return [
    rule("*", "*", "ask"),
    rule("read", "*", "allow"),
    rule("read", "*.env", "ask"),
    rule("read", "*.env.*", "ask"),
    rule("read", "*.env.example", "allow"),
    rule("glob", "*", "allow"),
    rule("grep", "*", "allow"),
    rule("skill", "*", "allow"),
    rule("question", "*", "allow"),
    // Code Mode: the tools it runs keep their own rules.
    rule("execute", "*", "allow"),
    rule("edit", "*", editEffect),
    // zcp's tools that only read; the ones that change the project (deploy,
    // env, import, delete, …) ask like any other action. The `*` ask above
    // already overrides the `zerops_*` allowance zcp writes into OpenCode's
    // config, as zcp's contract wants of a person's own permission rules.
    ...[...ZCP_READ_ONLY_TOOLS].map((tool) => rule(`zerops_${tool}`, "*", "allow")),
    ...planRules,
  ];
}

/**
 * How an OpenCode tool that returned ended, by its own result: a shell that exited non-zero or was
 * ended by a signal returns its output as a success and says so in `metadata.exit`, `signal` or
 * `killed` (OpenCode 2.6's shell result). Any other tool's error comes as `session.tool.failed`.
 */
export function openCodeToolEnd(metadata: unknown): "completed" | "failed" {
  if (!P.isObject(metadata)) return "completed";
  const { exit, signal, killed } = metadata;
  return (typeof exit === "number" && exit !== 0) || typeof signal === "string" || killed === true
    ? "failed"
    : "completed";
}

/** The plan agent's own allowed edit paths (its plan files), from its rules. */
export function openCodePlanPaths(agent: Pick<AgentInfo, "permissions"> | undefined) {
  return (agent?.permissions ?? []).filter(
    (entry) =>
      entry.effect === "allow" &&
      entry.resource !== "*" &&
      (entry.action === "edit" || entry.action === "external_directory"),
  );
}

/** What OpenCode offers a person on an ask; its "always" holds for the whole workspace. */
export const OPENCODE_APPROVAL_OPTIONS: ReadonlyArray<ProviderApprovalOption> = [
  { decision: "accept", label: "Allow once" },
  {
    decision: "acceptAlways",
    label: "Allow for workspace",
    warning: "Applies to matching requests in other OpenCode sessions in this workspace.",
  },
  { decision: "decline", label: "Deny" },
];

export function toOpenCodePermissionReply(
  decision: ProviderApprovalDecision,
): "once" | "always" | "reject" {
  switch (decision) {
    case "accept":
    case "acceptForSession":
      return "once";
    case "acceptAlways":
      return "always";
    case "decline":
    case "cancel":
    default:
      return "reject";
  }
}

const text = (value: string | undefined, fallback: string) => value?.trim() || fallback;

/**
 * A form OpenCode asks (its question tool), as the questions Mate shows; or
 * what it holds that Mate cannot show, for the caller to decline.
 */
export function openCodeFormQuestions(
  form: Pick<FormInfo, "fields">,
): { readonly questions: ReadonlyArray<UserInputQuestion> } | { readonly unsupported: string } {
  const questions: Array<UserInputQuestion> = [];
  for (const [index, field] of form.fields.entries()) {
    if (field.type === "external") return { unsupported: "a link to open" };
    if (field.type !== "string" && field.type !== "multiselect") {
      return { unsupported: `a ${field.type} value` };
    }
    if (field.hidden === true) return { unsupported: "a hidden field" };
    if ((field.when?.length ?? 0) > 0) return { unsupported: "a field that depends on another" };
    const header = text(field.title, `Question ${index + 1}`);
    const options = (field.options ?? []).map((option) => {
      const label = text(option.label, text(option.value, "Option"));
      return { label, description: text(option.description, label), value: option.value };
    });
    questions.push({
      id: field.key,
      header,
      question: text(field.description, header),
      options,
      multiSelect: field.type === "multiselect",
      ...(field.custom === true || options.length === 0 ? { allowCustomAnswer: true } : {}),
    });
  }
  return { questions };
}

/** The person's answers, keyed by question id, as the form's reply. */
export function toOpenCodeFormAnswer(
  form: Pick<FormInfo, "fields">,
  answers: Readonly<Record<string, unknown>>,
): Record<string, string | ReadonlyArray<string>> {
  const answer: Record<string, string | ReadonlyArray<string>> = {};
  for (const field of form.fields) {
    const raw = answers[field.key];
    const values = (Array.isArray(raw) ? raw : [raw]).filter(
      (value): value is string => typeof value === "string" && value.trim().length > 0,
    );
    // An explicit empty list answers an optional multiselect with "none".
    if (field.type === "multiselect" && (Array.isArray(raw) || values.length > 0)) {
      answer[field.key] = values;
    } else if (values.length > 0) {
      answer[field.key] = values.join(", ");
    }
  }
  return answer;
}

function ensureRuntimeError(
  operation: OpenCodeRuntimeError["operation"],
  detail: string,
  cause: unknown,
): OpenCodeRuntimeError {
  return OpenCodeRuntimeError.is(cause)
    ? cause
    : new OpenCodeRuntimeError({ operation, detail, cause });
}

export const createOpenCodeClient: OpenCodeRuntimeShape["createOpenCodeClient"] = (input) =>
  OpenCode.make({
    baseUrl: input.baseUrl,
    ...(input.serverPassword
      ? {
          headers: {
            Authorization: `Basic ${Buffer.from(`opencode:${input.serverPassword}`, "utf8").toString("base64")}`,
          },
        }
      : {}),
  });

const makeOpenCodeRuntime = Effect.gen(function* () {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const netService = yield* NetService.NetService;
  const hostPlatform = yield* HostProcessPlatform;
  const resolveCommand = (command: string, args: ReadonlyArray<string>, env?: NodeJS.ProcessEnv) =>
    resolveSpawnCommand(command, args, env ? { env } : {});

  const runOpenCodeCommand: OpenCodeRuntimeShape["runOpenCodeCommand"] = (input) =>
    Effect.gen(function* () {
      const spawnCommand = yield* resolveCommand(input.binaryPath, input.args, input.environment);
      const child = yield* spawner.spawn(
        ChildProcess.make(spawnCommand.command, spawnCommand.args, {
          detached: hostPlatform !== "win32",
          shell: spawnCommand.shell,
          ...(input.cwd ? { cwd: input.cwd } : {}),
          ...(input.environment ? { env: input.environment } : { extendEnv: true }),
        }),
      );
      const terminateCommandGroup =
        hostPlatform === "win32"
          ? child.kill({ killSignal: "SIGKILL" }).pipe(Effect.asVoid)
          : Effect.sync(() => {
              try {
                process.kill(-Number(child.pid), "SIGKILL");
              } catch {
                // The command and its process group may already have exited.
              }
            });
      yield* Effect.addFinalizer(() => terminateCommandGroup.pipe(Effect.ignore));
      const collectOptions =
        input.maxOutputBytes === undefined ? undefined : { maxBytes: input.maxOutputBytes };
      const [stdout, stderr, code] = yield* Effect.all(
        [
          collectStreamAsString(child.stdout, collectOptions),
          collectStreamAsString(child.stderr, collectOptions),
          child.exitCode,
        ],
        { concurrency: "unbounded" },
      );
      const exitCode = Number(code);
      if (yield* isWindowsCommandNotFound(exitCode, stderr)) {
        return yield* new OpenCodeRuntimeError({
          operation: "runOpenCodeCommand",
          detail: `spawn ${input.binaryPath} ENOENT`,
        });
      }
      return {
        stdout,
        stderr,
        code: exitCode,
      } satisfies OpenCodeCommandResult;
    }).pipe(
      Effect.scoped,
      Effect.mapError((cause) =>
        ensureRuntimeError(
          "runOpenCodeCommand",
          `Failed to execute '${input.binaryPath} ${input.args.join(" ")}': ${openCodeRuntimeErrorDetail(cause)}`,
          cause,
        ),
      ),
    );

  const startOpenCodeServerProcess: OpenCodeRuntimeShape["startOpenCodeServerProcess"] = (input) =>
    Effect.gen(function* () {
      // Bind this server's lifetime to the caller's scope. When the caller's
      // scope closes, the spawned child is killed and all associated fibers
      // are interrupted automatically — no `close()` method needed.
      const runtimeScope = yield* Scope.Scope;

      const hostname = input.hostname ?? DEFAULT_HOSTNAME;
      const port =
        input.port ??
        (yield* netService.findAvailablePort(0).pipe(
          Effect.mapError(
            (cause) =>
              new OpenCodeRuntimeError({
                operation: "startOpenCodeServerProcess",
                detail: `Failed to find available port: ${openCodeRuntimeErrorDetail(cause)}`,
                cause,
              }),
          ),
        ));
      const timeoutMs = input.timeoutMs ?? DEFAULT_OPENCODE_SERVER_TIMEOUT_MS;
      const args = ["serve", `--hostname=${hostname}`, `--port=${port}`];
      const spawnCommand = yield* resolveCommand(input.binaryPath, args, input.environment);
      const serverPassword = input.serverPassword ?? generateOpenCodeServerPassword();
      // The password is set here alone: OpenCode still reads the V1 variable, so it goes.
      const { OPENCODE_SERVER_PASSWORD: _inherited, ...environment } =
        input.environment ?? process.env;

      const child = yield* spawner
        .spawn(
          ChildProcess.make(spawnCommand.command, spawnCommand.args, {
            detached: hostPlatform !== "win32",
            shell: spawnCommand.shell,
            env: {
              ...environment,
              OPENCODE_PASSWORD: serverPassword,
              // Respect an OPENCODE_CONFIG_CONTENT provided by the caller or
              // the inherited process environment, only falling back to the
              // empty config when neither is set.
              OPENCODE_CONFIG_CONTENT: resolveOpenCodeConfigContent(input.environment),
            },
            extendEnv: false,
          }),
        )
        .pipe(
          Effect.provideService(Scope.Scope, runtimeScope),
          Effect.mapError(
            (cause) =>
              new OpenCodeRuntimeError({
                operation: "startOpenCodeServerProcess",
                detail: `Failed to spawn OpenCode server process: ${openCodeRuntimeErrorDetail(cause)}`,
                cause,
              }),
          ),
        );

      const killOpenCodeProcessGroup = (signal: NodeJS.Signals) =>
        hostPlatform === "win32"
          ? child.kill({ killSignal: signal, forceKillAfter: "1 second" }).pipe(Effect.asVoid)
          : Effect.sync(() => {
              try {
                process.kill(-Number(child.pid), signal);
              } catch {
                // The direct child may already have exited after starting the
                // server; the process group kill is best-effort cleanup for
                // any serve process left in that group.
              }
            });
      const terminateChild = killOpenCodeProcessGroup("SIGTERM").pipe(
        Effect.andThen(Effect.sleep("1 second")),
        Effect.andThen(killOpenCodeProcessGroup("SIGKILL")),
        Effect.ignore,
      );
      yield* Scope.addFinalizer(runtimeScope, terminateChild);

      const stdoutRef = yield* Ref.make<string | null>("");
      const stderrRef = yield* Ref.make<string | null>("");
      const readyDeferred = yield* Deferred.make<string, OpenCodeRuntimeError>();

      const setReadyFromStdoutChunk = (chunk: string) =>
        Ref.modify(stdoutRef, (stdout) => {
          if (stdout === null) {
            return [null, null] as const;
          }
          const nextStdout = `${stdout}${chunk}`;
          return [
            parseServerUrlFromOutput(nextStdout),
            nextStdout.slice(-OPENCODE_SERVER_STARTUP_MAX_OUTPUT_CHARS),
          ] as const;
        }).pipe(
          Effect.flatMap((parsed) =>
            parsed ? Deferred.succeed(readyDeferred, parsed).pipe(Effect.ignore) : Effect.void,
          ),
        );

      const stdoutFiber = yield* child.stdout.pipe(
        Stream.decodeText(),
        Stream.runForEach(setReadyFromStdoutChunk),
        Effect.ignore,
        Effect.forkIn(runtimeScope),
      );
      const stderrFiber = yield* child.stderr.pipe(
        Stream.decodeText(),
        Stream.runForEach((chunk) =>
          Ref.update(stderrRef, (stderr) =>
            stderr === null
              ? null
              : `${stderr}${chunk}`.slice(-OPENCODE_SERVER_STARTUP_MAX_OUTPUT_CHARS),
          ),
        ),
        Effect.ignore,
        Effect.forkIn(runtimeScope),
      );

      const exitFiber = yield* child.exitCode.pipe(
        Effect.flatMap((code) =>
          Effect.gen(function* () {
            const stdout = (yield* Ref.get(stdoutRef)) ?? "";
            const stderr = (yield* Ref.get(stderrRef)) ?? "";
            const exitCode = Number(code);
            yield* Deferred.fail(
              readyDeferred,
              new OpenCodeRuntimeError({
                operation: "startOpenCodeServerProcess",
                detail: [
                  `OpenCode server exited before startup completed (code: ${String(exitCode)}).`,
                  stdout.trim() ? `stdout:\n${stdout.trim()}` : null,
                  stderr.trim() ? `stderr:\n${stderr.trim()}` : null,
                ]
                  .filter(Boolean)
                  .join("\n\n"),
                cause: { exitCode, stdout, stderr },
              }),
            ).pipe(Effect.ignore);
          }),
        ),
        Effect.ignore,
        Effect.forkIn(runtimeScope),
      );

      const readyExit = yield* Effect.exit(
        Deferred.await(readyDeferred).pipe(Effect.timeoutOption(timeoutMs)),
      );

      if (Exit.isFailure(readyExit) || Option.isNone(readyExit.value)) {
        yield* Fiber.interruptAll([stdoutFiber, stderrFiber, exitFiber]).pipe(Effect.ignore);
      }

      if (Exit.isFailure(readyExit)) {
        const squashed = Cause.squash(readyExit.cause);
        return yield* ensureRuntimeError(
          "startOpenCodeServerProcess",
          `Failed while waiting for OpenCode server startup: ${openCodeRuntimeErrorDetail(squashed)}`,
          squashed,
        );
      }

      const readyOption = readyExit.value;
      if (Option.isNone(readyOption)) {
        return yield* new OpenCodeRuntimeError({
          operation: "startOpenCodeServerProcess",
          detail: `Timed out waiting for OpenCode server start after ${timeoutMs}ms.`,
        });
      }

      // Keep draining both pipes until the process scope closes. Stopping the
      // readers can block OpenCode when its output buffers fill. Startup output
      // is no longer needed, so discard later output instead of retaining it.
      yield* Ref.set(stdoutRef, null);
      yield* Ref.set(stderrRef, null);

      const url = readyOption.value;
      const version = yield* verifyOpenCodeServerVersion(
        createOpenCodeClient({ baseUrl: url, serverPassword }),
      );

      return {
        url,
        serverPassword,
        version,
        isRunning: child.isRunning.pipe(Effect.orElseSucceed(() => false)),
        exitCode: child.exitCode.pipe(
          Effect.map(Number),
          Effect.orElseSucceed(() => 0),
        ),
      } satisfies OpenCodeServerProcess;
    });

  const connectToOpenCodeServer: OpenCodeRuntimeShape["connectToOpenCodeServer"] = (input) => {
    const serverUrl = input.serverUrl?.trim();
    if (serverUrl) {
      const serverPassword = input.serverPassword;
      return verifyOpenCodeServerVersion(
        createOpenCodeClient({
          baseUrl: serverUrl,
          ...(serverPassword !== undefined ? { serverPassword } : {}),
        }),
      ).pipe(
        Effect.map((version) => ({
          url: serverUrl,
          ...(serverPassword !== undefined ? { serverPassword } : {}),
          version,
          exitCode: null,
          external: true,
        })),
      );
    }

    return startOpenCodeServerProcess({
      binaryPath: input.binaryPath,
      ...(input.serverPassword !== undefined ? { serverPassword: input.serverPassword } : {}),
      ...(input.environment !== undefined ? { environment: input.environment } : {}),
      ...(input.port !== undefined ? { port: input.port } : {}),
      ...(input.hostname !== undefined ? { hostname: input.hostname } : {}),
      ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
    }).pipe(
      Effect.map((server) => ({
        url: server.url,
        serverPassword: server.serverPassword,
        version: server.version,
        exitCode: server.exitCode,
        external: false,
      })),
    );
  };

  return {
    startOpenCodeServerProcess,
    connectToOpenCodeServer,
    runOpenCodeCommand,
    createOpenCodeClient,
  } satisfies OpenCodeRuntimeShape;
});

export class OpenCodeRuntime extends Context.Service<OpenCodeRuntime, OpenCodeRuntimeShape>()(
  "t3/provider/opencodeRuntime",
) {}

export const OpenCodeRuntimeLive = Layer.effect(OpenCodeRuntime, makeOpenCodeRuntime).pipe(
  Layer.provide(NetService.layer),
);
