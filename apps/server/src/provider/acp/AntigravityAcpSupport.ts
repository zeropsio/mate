import {
  ANTIGRAVITY_DEFAULT_MODEL,
  PROVIDER_SEND_TURN_MAX_FILE_BYTES,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
  type ProviderSendTurnInput,
  type RuntimeMode,
} from "@t3tools/contracts";
import { compareSemverVersions, parseSemver } from "@t3tools/shared/semver";
import {
  ATTACHED_FILE_UNREADABLE,
  ATTACHED_PICTURE_UNREADABLE,
} from "@t3tools/shared/threadStatus";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as EffectAcpErrors from "effect-acp/errors";
import type * as EffectAcpSchema from "effect-acp/compat";

import { isCompactTurn } from "../compactCommand.ts";
import { resolveAttachmentPath } from "../../attachmentStore.ts";
import { withoutPictureOriginals } from "../../providerPictures.ts";
import * as AcpSessionRuntime from "./AcpSessionRuntime.ts";
import { normalizeAntigravitySessionUpdate } from "./AntigravityProtocol.ts";

export interface AntigravityAcpRuntimeInput extends Omit<
  AcpSessionRuntime.AcpSessionRuntimeOptions,
  | "authMethodId"
  | "cancelBehavior"
  | "clientCapabilities"
  | "resumeMethod"
  | "transformSessionUpdate"
> {
  readonly childProcessSpawner: ChildProcessSpawner.ChildProcessSpawner["Service"];
  /**
   * Advertise `fs.readTextFile` and `fs.writeTextFile`. The agent then routes
   * workspace reads and writes through T3, which turns each edit into a
   * `session/request_permission` with the file content, instead of writing
   * through its own tools. Chat sessions turn this on. Setup, probe, and text
   * generation helpers leave it off so they never touch a workspace.
   */
  readonly clientFileSystem?: boolean;
}

/**
 * What would run agy on a Gemini API key or a Google Cloud project instead of
 * the person's Google sign-in (agy reads `GEMINI_API_KEY` to "run against the
 * Gemini API directly without signing in", and the Cloud variables for Vertex):
 * a project keeps its own keys, and its bill, away from the agent.
 */
export const GOOGLE_BILLING_VARIABLES = [
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "GOOGLE_APPLICATION_CREDENTIALS",
  "GOOGLE_CLOUD_PROJECT",
  "GOOGLE_CLOUD_LOCATION",
  "GOOGLE_CLOUD_QUOTA_PROJECT",
  "GOOGLE_GENAI_USE_VERTEXAI",
] as const;

/** `environment` without {@link GOOGLE_BILLING_VARIABLES}, whatever their case; never mutates it. */
export function withoutGoogleBilling(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const billing = new Set<string>(GOOGLE_BILLING_VARIABLES);
  return Object.fromEntries(
    Object.entries(environment).filter(([name]) => !billing.has(name.toUpperCase())),
  );
}

/**
 * `agy acp`, the agy CLI's own ACP server. It signs in with the Google login
 * `agy acp --login` saved; full access is agy's own flag for approving every
 * tool request, and a caller's own Gemini folder (`--gemini-dir`) keeps that
 * login while dropping the user's MCP servers and hooks. agy reads its working
 * folder and its temporary folder (`TMPDIR`, else `/tmp`) without asking and
 * puts every other read to `session/request_permission` (measured, agy
 * 1.5.18): `temporaryDirectory` moves the second off `/tmp`. `logFile` is where agy logs, so the
 * profile's MCP servers can be waited on (`AntigravityProfileMcp.ts`).
 */
export function buildAntigravityAcpSpawnInput(input: {
  readonly binaryPath: string;
  readonly cwd: string;
  readonly environment: NodeJS.ProcessEnv;
  readonly runtimeMode?: RuntimeMode | undefined;
  readonly geminiDirectory?: string | undefined;
  readonly temporaryDirectory?: string | undefined;
  readonly logFile?: string | undefined;
}): AcpSessionRuntime.AcpSpawnInput {
  return {
    command: input.binaryPath || "agy",
    args: [
      "acp",
      ...(input.runtimeMode === "full-access" ? ["--dangerously-skip-permissions"] : []),
      ...(input.geminiDirectory === undefined ? [] : ["--gemini-dir", input.geminiDirectory]),
      ...(input.logFile === undefined ? [] : ["--log-file", input.logFile]),
    ],
    cwd: input.cwd,
    env:
      input.temporaryDirectory === undefined
        ? input.environment
        : { ...input.environment, TMPDIR: input.temporaryDirectory },
  };
}

/**
 * From agy 1.5.26 a session's MCP servers reach the model only through agy's `call_mcp_tool`,
 * found on demand, unless the session's `_meta.antigravity.eagerMcpServers` names them.
 */
const EAGER_MCP_SERVERS_RELEASE = "1.5.26";

/**
 * The `_meta` a conversation's agy session opens with: an agy that loads servers lazily is told
 * to load every server the session hands it (the thread's own tools) up front, so the model sees
 * their tools as its own. An older or unknown agy, or a session without servers, gets none.
 */
export function antigravitySessionMeta(
  version: string | null,
  mcpServers: ReadonlyArray<EffectAcpSchema.McpServer>,
): EffectAcpSchema.NewSessionRequest["_meta"] | undefined {
  if (mcpServers.length === 0 || version === null || parseSemver(version) === null) return;
  if (compareSemverVersions(version, EAGER_MCP_SERVERS_RELEASE) < 0) return;
  return { antigravity: { eagerMcpServers: mcpServers.map((server) => server.name) } };
}

export const ANTIGRAVITY_SIGN_IN_REQUIRED_MESSAGE = "Sign in to Antigravity before you continue.";

const isAcpRequestError = Schema.is(EffectAcpErrors.AcpRequestError);

/**
 * agy's answers when it has no Google login: `session/new` refuses with -32000
 * "Authentication required", and `authenticate` with -32603 naming
 * `agy acp --login` where no browser can open (measured, agy 1.5.13).
 */
export function isAntigravitySignInRequiredError(error: unknown): boolean {
  return (
    isAcpRequestError(error) &&
    (error.code === -32000 ||
      (error.code === -32603 && error.errorMessage.includes("agy acp --login")))
  );
}

/** Sessions sign in with the saved Google login; agy refuses a browser sign-in in a container. */
export const makeAntigravityAcpRuntime = Effect.fn("makeAntigravityAcpRuntime")(function* (
  input: AntigravityAcpRuntimeInput,
): Effect.fn.Return<
  AcpSessionRuntime.AcpSessionRuntime["Service"],
  EffectAcpErrors.AcpError,
  SecureRandom.SecureRandom | Scope.Scope
> {
  const context = yield* Layer.build(
    AcpSessionRuntime.layer({
      ...input,
      authMethodId: "oauth-personal",
      resumeMethod: "resume",
      cancelBehavior: "wait-for-prompt",
      clientCapabilities: {
        fs: {
          readTextFile: input.clientFileSystem === true,
          writeTextFile: input.clientFileSystem === true,
        },
        terminal: false,
      },
      transformSessionUpdate: normalizeAntigravitySessionUpdate,
    }).pipe(
      Layer.provide(
        Layer.succeed(ChildProcessSpawner.ChildProcessSpawner, input.childProcessSpawner),
      ),
    ),
  );
  return yield* Effect.service(AcpSessionRuntime.AcpSessionRuntime).pipe(Effect.provide(context));
});

/**
 * agy's session modes (`default`, `accept-edits`, `plan`, and `auto` where the
 * account offers it). Full access is `default` under agy's own
 * `--dangerously-skip-permissions` ({@link buildAntigravityAcpSpawnInput}),
 * and `auto` stays `default`: agy offers its Auto mode to some accounts only.
 */
export function antigravityPermissionMode(runtimeMode: RuntimeMode): string {
  switch (runtimeMode) {
    case "auto-accept-edits":
      return "accept-edits";
    case "full-access":
    case "auto":
    case "approval-required":
      return "default";
  }
}

function antigravityModelOptions(
  configOptions: ReadonlyArray<EffectAcpSchema.SessionConfigOption>,
) {
  const model = configOptions.find((option) => option.id === "model");
  if (model?.type !== "select") return [];
  return model.options.flatMap((entry) => ("value" in entry ? [entry] : entry.options));
}

/**
 * Resolves the model a turn should run on. A saved selection is reapplied
 * as-is. The provider default alias resolves to `defaultModel` when the
 * account offers it, so T3 can pick a newer model than the one Google marks
 * current. Otherwise the agent's current selection stands.
 */
export function resolveAntigravityModel(input: {
  readonly configOptions: ReadonlyArray<EffectAcpSchema.SessionConfigOption>;
  readonly model: string | null | undefined;
  readonly defaultModel?: string | undefined;
}): string | undefined {
  const modelConfig = input.configOptions.find((option) => option.id === "model");
  const current = modelConfig?.type === "select" ? modelConfig.currentValue : undefined;
  if (input.model && input.model !== ANTIGRAVITY_DEFAULT_MODEL) return input.model;
  const options = antigravityModelOptions(input.configOptions);
  return input.defaultModel && options.some((option) => option.value === input.defaultModel)
    ? input.defaultModel
    : current;
}

/**
 * Never replace a saved selection with the default returned by a cold resume. A session's first
 * write (`binds`) is sent even when agy names the model current: agy can name a current model it
 * has not bound yet, and then fails the first prompt; later ones only when the model changes. One
 * the session's list lacks goes to agy as asked: a live session keeps the list it opened with, so
 * agy decides on a model added since, and its refusal is said as a model the account lacks.
 */
export const applyAntigravityAcpModelSelection = Effect.fn("applyAntigravityAcpModelSelection")(
  function* <E>(input: {
    readonly runtime: Pick<
      AcpSessionRuntime.AcpSessionRuntime["Service"],
      "getConfigOptions" | "setModel"
    >;
    readonly model: string | null | undefined;
    /** Model to select for the provider default alias. See `resolveAntigravityModel`. */
    readonly defaultModel?: string | undefined;
    /** The session's first write, before its first prompt. */
    readonly binds?: boolean;
    readonly mapError: (cause: EffectAcpErrors.AcpError) => E;
  }): Effect.fn.Return<string | undefined, E> {
    const configOptions = yield* input.runtime.getConfigOptions;
    const modelConfig = configOptions.find((option) => option.id === "model");
    const current = modelConfig?.type === "select" ? modelConfig.currentValue : undefined;
    const resolved = resolveAntigravityModel({
      configOptions,
      model: input.model,
      defaultModel: input.defaultModel,
    });
    // The default alias never sends an internal ID. It selects the manifest
    // default the account offers, and otherwise leaves the agent's choice alone.
    const ours =
      (Boolean(input.model) && input.model !== ANTIGRAVITY_DEFAULT_MODEL) ||
      (input.defaultModel !== undefined && resolved === input.defaultModel);
    if (resolved === undefined || !ours) return current;
    const listed = antigravityModelOptions(configOptions).some(
      (option) => option.value === resolved,
    );
    yield* input.runtime
      .setModel(resolved, { unlisted: !listed, resend: input.binds === true })
      .pipe(
        Effect.catchTags({
          AcpRequestError: (refused) =>
            Effect.fail(
              listed || isAntigravitySignInRequiredError(refused)
                ? refused
                : EffectAcpErrors.AcpRequestError.invalidParams(
                    `Antigravity model '${resolved}' is unavailable for this Google account. Select an available model.`,
                  ),
            ),
        }),
        Effect.mapError(input.mapError),
      );
    return resolved;
  },
);

const IMAGE_MIME_TYPES = new Set(["image/bmp", "image/jpeg", "image/png", "image/webp"]);
const TEXT_MIME_TYPES = new Set([
  "application/json",
  "application/ld+json",
  "application/javascript",
  "application/typescript",
  "application/xml",
  "application/yaml",
  "application/x-yaml",
  "application/x-sh",
]);
const TEXT_FILE_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".mdx",
  ".json",
  ".jsonl",
  ".yaml",
  ".yml",
  ".toml",
  ".xml",
  ".csv",
  ".tsv",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".ts",
  ".tsx",
  ".html",
  ".css",
  ".scss",
  ".less",
  ".py",
  ".rs",
  ".go",
  ".java",
  ".kt",
  ".swift",
  ".c",
  ".h",
  ".cc",
  ".cpp",
  ".hpp",
  ".cs",
  ".rb",
  ".php",
  ".sh",
  ".bash",
  ".zsh",
  ".sql",
  ".graphql",
  ".svelte",
  ".vue",
  ".log",
  ".diff",
  ".patch",
  ".ini",
  ".conf",
]);
const ANTIGRAVITY_MAX_TEXT_ATTACHMENT_BYTES = 1024 * 1024;
const MAX_TOTAL_ATTACHMENT_BYTES = PROVIDER_SEND_TURN_MAX_FILE_BYTES;
// agy refuses a whole prompt whose decoded images exceed 30 MiB (-32602).
const ANTIGRAVITY_MAX_INLINE_IMAGE_BYTES = 30 * 1024 * 1024;

/**
 * What a turn sends agy: the person's prompt, then Mate's own instructions. agy reads a slash
 * command only when it comes alone, so Summarise goes without them.
 */
export const antigravityTurnPrompt = (
  input: Pick<ProviderSendTurnInput, "input" | "attachments">,
  prompt: ReadonlyArray<EffectAcpSchema.ContentBlock>,
  instructions: ReadonlyArray<string>,
): ReadonlyArray<EffectAcpSchema.ContentBlock> =>
  isCompactTurn(input)
    ? prompt
    : [...prompt, ...instructions.map((text) => ({ type: "text" as const, text }))];

/**
 * Sends supported uploads as native ACP content. Other files, and native
 * candidates over their limits, reach the agent through the saved path
 * ProviderService puts in the text block.
 */
export const buildAntigravityPrompt = Effect.fn("buildAntigravityPrompt")(function* (input: {
  readonly input: ProviderSendTurnInput["input"];
  readonly attachments: ProviderSendTurnInput["attachments"];
  readonly attachmentsDir: string;
}): Effect.fn.Return<
  ReadonlyArray<EffectAcpSchema.ContentBlock>,
  EffectAcpErrors.AcpError,
  FileSystem.FileSystem | Path.Path
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const blocks: Array<EffectAcpSchema.ContentBlock> = [];
  const text = input.input?.trim();
  if (text) blocks.push({ type: "text", text });
  let totalBytes = 0;
  let inlineImageBytes = 0;

  for (const attachment of withoutPictureOriginals(input.input ?? "", input.attachments ?? [])) {
    const isPastedText =
      attachment.type === "file" &&
      "source" in attachment &&
      attachment.source?._tag === "pasted-text";
    // ProviderService has already put the file path in the text block. Keep a
    // folded clipboard paste lazy so the agent can search or sample it rather
    // than paying to embed the entire resource in context immediately.
    const mimeType = attachment.mimeType.toLowerCase().split(";", 1)[0] ?? "";
    const image = attachment.type === "image" && IMAGE_MIME_TYPES.has(mimeType);
    const pdf = attachment.type === "file" && mimeType === "application/pdf";
    const textFile =
      attachment.type === "file" &&
      (mimeType.startsWith("text/") ||
        TEXT_MIME_TYPES.has(mimeType) ||
        TEXT_FILE_EXTENSIONS.has(path.extname(attachment.name).toLowerCase()));
    // agy takes no audio (`promptCapabilities.audio` is false): an audio file goes by its path.
    // What it could not read, as the person attached it: a picture, or a file.
    const unreadable = image ? ATTACHED_PICTURE_UNREADABLE : ATTACHED_FILE_UNREADABLE;
    const isPathOnly = attachment.type === "file" && (isPastedText || (!pdf && !textFile));
    if (attachment.type === "image" && !image) {
      return yield* EffectAcpErrors.AcpRequestError.invalidParams(
        `Antigravity does not support '${attachment.name}' (${attachment.mimeType}). Attach a BMP, JPEG, PNG, WebP, PDF, or text file.`,
      );
    }
    const attachmentPath = resolveAttachmentPath({
      attachmentsDir: input.attachmentsDir,
      attachment,
    });
    if (!attachmentPath) {
      return yield* EffectAcpErrors.AcpRequestError.invalidParams(unreadable);
    }
    const info = yield* fileSystem
      .stat(attachmentPath)
      .pipe(Effect.mapError(() => EffectAcpErrors.AcpRequestError.invalidParams(unreadable)));
    if (info.type !== "File") {
      return yield* EffectAcpErrors.AcpRequestError.invalidParams(unreadable);
    }
    if (isPathOnly) continue;
    const size = Number(info.size);
    const limit = image
      ? PROVIDER_SEND_TURN_MAX_IMAGE_BYTES
      : pdf
        ? MAX_TOTAL_ATTACHMENT_BYTES
        : ANTIGRAVITY_MAX_TEXT_ATTACHMENT_BYTES;
    if (attachment.type === "file" && size > limit) continue;
    // Past the message's budget, or a picture past agy's image budget, an attachment goes by the
    // path already in the prompt's text.
    if (
      size <= limit &&
      (totalBytes + size > MAX_TOTAL_ATTACHMENT_BYTES ||
        (image && inlineImageBytes + size > ANTIGRAVITY_MAX_INLINE_IMAGE_BYTES))
    ) {
      continue;
    }
    if (size > limit) {
      return yield* EffectAcpErrors.AcpRequestError.invalidParams(
        `Image '${attachment.name}' is too large. Antigravity accepts images up to 10 MiB.`,
      );
    }
    totalBytes += size;
    const uri = yield* path.toFileUrl(attachmentPath).pipe(
      Effect.map((url) => url.href),
      Effect.mapError(() => EffectAcpErrors.AcpRequestError.invalidParams(unreadable)),
    );
    if (pdf) {
      blocks.push({ type: "resource_link", uri, name: attachment.name, mimeType });
      continue;
    }
    const bytes = yield* fileSystem.stream(attachmentPath, { bytesToRead: limit + 1 }).pipe(
      Stream.runCollect,
      Effect.map((chunks) => Buffer.concat(chunks)),
      Effect.mapError(() => EffectAcpErrors.AcpRequestError.invalidParams(unreadable)),
    );
    totalBytes += bytes.length - size;
    if (image) inlineImageBytes += bytes.length;
    if (
      bytes.length > limit ||
      totalBytes > MAX_TOTAL_ATTACHMENT_BYTES ||
      inlineImageBytes > ANTIGRAVITY_MAX_INLINE_IMAGE_BYTES
    ) {
      return yield* EffectAcpErrors.AcpRequestError.invalidParams(
        `Attachment '${attachment.name}' changed while being read and is too large.`,
      );
    }
    if (image) {
      blocks.push({ type: "image", data: Buffer.from(bytes).toString("base64"), mimeType });
    } else {
      const decoded = Option.liftThrowable((data: Uint8Array) =>
        new TextDecoder("utf-8", { fatal: true }).decode(data),
      )(bytes);
      // Another encoding, or binary data under a text name, goes by its path (already in the
      // prompt's text) for the agent to read with its own tools.
      if (Option.isNone(decoded) || decoded.value.includes("\0")) {
        totalBytes -= bytes.length;
        continue;
      }
      blocks.push({ type: "resource", resource: { uri, mimeType, text: decoded.value } });
    }
  }
  if (blocks.length === 0) {
    return yield* EffectAcpErrors.AcpRequestError.invalidParams(
      "A turn requires text or supported attachments.",
    );
  }
  return blocks;
});
