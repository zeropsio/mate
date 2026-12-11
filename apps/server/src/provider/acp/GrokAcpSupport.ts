import { type GrokSettings, ProviderDriverKind, type RuntimeMode } from "@t3tools/contracts";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Scope from "effect/Scope";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as EffectAcpErrors from "effect-acp/errors";
import type * as EffectAcpSchema from "effect-acp/compat";
import { normalizeModelSlug } from "@t3tools/shared/model";

import * as AcpSessionRuntime from "./AcpSessionRuntime.ts";
import { makeXAiPromptCompletionRuntime } from "./XAiAcpExtension.ts";

const GROK_OAUTH2_REFERRER_ENV = "GROK_OAUTH2_REFERRER";
const T3_CODE_OAUTH_REFERRER = "t3code";
/**
 * Grok Build's one sign-in method (`initialize`'s `authMethods`, measured on 2.0.15: "Sign in
 * with Cursor"). Signed out, `authenticate` with it starts a browser sign-in nobody can finish
 * from a container, so it is sent only when the agent refuses a session for want of a sign-in.
 */
const GROK_BUILD_AUTH_METHOD = "grok.com";
const GROK_DRIVER_KIND = ProviderDriverKind.make("grok");

type GrokAcpRuntimeGrokSettings = Pick<GrokSettings, "binaryPath">;

interface GrokAcpRuntimeInput extends Omit<
  AcpSessionRuntime.AcpSessionRuntimeOptions,
  "authMethodId" | "clientCapabilities" | "spawn"
> {
  readonly childProcessSpawner: ChildProcessSpawner.ChildProcessSpawner["Service"];
  readonly grokSettings: GrokAcpRuntimeGrokSettings | null | undefined;
  readonly environment?: NodeJS.ProcessEnv;
  readonly runtimeMode?: RuntimeMode;
  /** A crewmate's refusals ({@link grokBuildConfinement}), on the argv before the agent's mode. */
  readonly confinement?: ReadonlyArray<string>;
}

function grokAcpModeArgs(runtimeMode?: RuntimeMode): ReadonlyArray<string> {
  switch (runtimeMode) {
    case "approval-required":
      return ["--permission-mode", "default", "agent", "stdio"];
    case "auto-accept-edits":
      return ["--permission-mode", "acceptEdits", "agent", "stdio"];
    case "auto":
      return ["--permission-mode", "auto", "agent", "stdio"];
    case "full-access":
      return ["agent", "--always-approve", "stdio"];
    default:
      return ["agent", "stdio"];
  }
}

/** The argv: a crewmate's refusals, then the mode, so no config file can override either. */
export function grokAcpSpawnArgs(
  runtimeMode?: RuntimeMode,
  confinement: ReadonlyArray<string> = [],
): ReadonlyArray<string> {
  return [...confinement, ...grokAcpModeArgs(runtimeMode)];
}

/** Every entry beside the way down from `/` to `root`, as absolute paths. */
const besideTheWayDown = <E>(
  root: string,
  entriesOf: (directory: string) => Effect.Effect<ReadonlyArray<string>, E>,
) => {
  const segments = root.split("/").filter((segment) => segment !== "");
  return Effect.map(
    Effect.forEach(segments, (kept, depth) => {
      const directory = `/${segments.slice(0, depth).join("/")}`;
      return Effect.map(entriesOf(directory), (entries) =>
        entries
          .filter((entry) => entry !== kept)
          .map((entry) => `${directory === "/" ? "" : directory}/${entry}`),
      );
    }),
    (paths) => paths.flat(),
  );
};

const refusals = (tool: "Read" | "Edit", paths: ReadonlyArray<string>) =>
  paths.flatMap((path) => ["--deny", `${tool}(${path})`, "--deny", `${tool}(${path}/**)`]);

/**
 * A crewmate's Grok Build refusals, as `--deny` flags: every read beside the way down to `reads`
 * and in its dot-folders, and every write beside the way down to `writes` and into its git
 * internals. Grok Build reads without asking, and a refusal always wins over an allowance, a
 * config file's included, so the rules name every entry beside the way down. A `Read` refusal
 * also holds for its searches and for the files a shell command reads, an `Edit` one for its
 * writes (Grok Build 2.0.15's permission rules). The gate judges everything else it asks about.
 */
export const grokBuildConfinement = <E>(
  confine: { readonly reads?: string | undefined; readonly writes?: string | undefined },
  entriesOf: (directory: string) => Effect.Effect<ReadonlyArray<string>, E>,
) =>
  Effect.gen(function* () {
    const reads =
      confine.reads === undefined
        ? []
        : [...(yield* besideTheWayDown(confine.reads, entriesOf)), `${confine.reads}/.*`];
    const writes =
      confine.writes === undefined
        ? []
        : [...(yield* besideTheWayDown(confine.writes, entriesOf)), `${confine.writes}/.git`];
    return [...refusals("Read", reads), ...refusals("Edit", writes)];
  });

function buildGrokAcpSpawnInput(
  grokSettings: GrokAcpRuntimeGrokSettings | null | undefined,
  cwd: string,
  environment?: NodeJS.ProcessEnv,
  runtimeMode?: RuntimeMode,
  confinement?: ReadonlyArray<string>,
): AcpSessionRuntime.AcpSpawnInput {
  return {
    command: grokSettings?.binaryPath || "grok",
    args: [...grokAcpSpawnArgs(runtimeMode, confinement)],
    cwd,
    env: {
      ...environment,
      [GROK_OAUTH2_REFERRER_ENV]: T3_CODE_OAUTH_REFERRER,
    },
  };
}

export const makeGrokAcpRuntime = (
  input: GrokAcpRuntimeInput,
): Effect.Effect<
  AcpSessionRuntime.AcpSessionRuntime["Service"],
  EffectAcpErrors.AcpError,
  SecureRandom.SecureRandom | Scope.Scope
> =>
  Effect.gen(function* () {
    const acpContext = yield* Layer.build(
      AcpSessionRuntime.layer({
        ...input,
        spawn: buildGrokAcpSpawnInput(
          input.grokSettings,
          input.cwd,
          input.environment,
          input.runtimeMode,
          input.confinement,
        ),
        authMethodId: GROK_BUILD_AUTH_METHOD,
        authenticateWhen: "required",
      }).pipe(
        Layer.provide(
          Layer.succeed(ChildProcessSpawner.ChildProcessSpawner, input.childProcessSpawner),
        ),
      ),
    );
    const runtime = yield* Effect.service(AcpSessionRuntime.AcpSessionRuntime).pipe(
      Effect.provide(acpContext),
    );
    return yield* makeXAiPromptCompletionRuntime(runtime);
  });

/**
 * T3's built-in Grok Build slug. It is the CLI's product name, not a model id the ACP accepts,
 * so selecting it means "use whatever model the Grok Build session currently runs on".
 */
export const GROK_DEFAULT_MODEL_SLUG = "grok-build";

export function resolveGrokAcpBaseModelId(model: string | null | undefined): string {
  const trimmed = model?.trim();
  const base = trimmed && trimmed.length > 0 ? trimmed : GROK_DEFAULT_MODEL_SLUG;
  return normalizeModelSlug(base, GROK_DRIVER_KIND) ?? GROK_DEFAULT_MODEL_SLUG;
}

const GROK_REASONING_EFFORT_TOKEN = /^[a-z0-9][a-z0-9._-]{0,31}$/i;

export function isValidGrokReasoningEffortToken(value: string): boolean {
  return GROK_REASONING_EFFORT_TOKEN.test(value);
}

export function normalizeGrokReasoningEffort(value: string | undefined): string | undefined {
  const effort = value?.trim();
  return effort && isValidGrokReasoningEffortToken(effort) ? effort : undefined;
}

type GrokSessionSetup =
  | EffectAcpSchema.LoadSessionResponse
  | EffectAcpSchema.NewSessionResponse
  | EffectAcpSchema.ResumeSessionResponse;

function grokModelConfigOption(sessionSetupResult: GrokSessionSetup) {
  return sessionSetupResult.configOptions?.find(
    (option) => option.category === "model" && option.type === "select",
  );
}

/**
 * A v1 Grok reports its model state and switches models with `session/set_model`. ACP v2 has
 * neither: the model is a select config option, set through `session/set_config_option`.
 */
export function grokSessionSelectsModelByConfigOption(
  sessionSetupResult: GrokSessionSetup,
): boolean {
  return (
    sessionSetupResult.models == null && grokModelConfigOption(sessionSetupResult) !== undefined
  );
}

export function currentGrokModelIdFromSessionSetup(
  sessionSetupResult: GrokSessionSetup,
): string | undefined {
  const configured = grokModelConfigOption(sessionSetupResult);
  return (
    sessionSetupResult.models?.currentModelId?.trim() ||
    (configured?.type === "select" ? configured.currentValue.trim() : undefined) ||
    undefined
  );
}

export function currentGrokReasoningEffortFromSessionSetup(
  sessionSetupResult: GrokSessionSetup,
): string | undefined {
  const modelState = sessionSetupResult.models;
  if (!modelState) {
    return undefined;
  }
  const currentModelId = modelState.currentModelId.trim();
  if (currentModelId.length === 0) {
    return undefined;
  }
  const currentModel = modelState.availableModels.find(
    (model) => model.modelId.trim() === currentModelId,
  );
  const reasoningEffort = currentModel?._meta?.reasoningEffort;
  return typeof reasoningEffort === "string"
    ? normalizeGrokReasoningEffort(reasoningEffort)
    : undefined;
}

export function applyGrokAcpModelSelection<E>(input: {
  readonly runtime: Pick<
    AcpSessionRuntime.AcpSessionRuntime["Service"],
    "setSessionModel" | "setModel"
  >;
  /** From {@link grokSessionSelectsModelByConfigOption}: the session speaks ACP v2's model option. */
  readonly selectsModelByConfigOption: boolean;
  readonly currentModelId: string | undefined;
  readonly currentReasoningEffort?: string | undefined;
  readonly requestedModelId: string | undefined;
  readonly requestedReasoningEffort?: string | undefined;
  readonly mapError: (cause: EffectAcpErrors.AcpError) => E;
}): Effect.Effect<string | undefined, E> {
  // The product slug is never sent over the wire; it keeps the session's current model.
  const requestedModelId =
    input.requestedModelId === GROK_DEFAULT_MODEL_SLUG ? undefined : input.requestedModelId;
  const modelChanged = requestedModelId !== undefined && requestedModelId !== input.currentModelId;
  // The model option carries no reasoning effort, so on ACP v2 only the model is applied.
  if (input.selectsModelByConfigOption) {
    return modelChanged
      ? input.runtime
          .setModel(requestedModelId)
          .pipe(Effect.mapError(input.mapError), Effect.as(requestedModelId))
      : Effect.succeed(input.currentModelId);
  }
  const reasoningProvided = input.requestedReasoningEffort !== undefined;
  const reasoningEffort = reasoningProvided
    ? normalizeGrokReasoningEffort(input.requestedReasoningEffort)
    : undefined;
  const reasoningEffortChanged =
    reasoningProvided && reasoningEffort !== input.currentReasoningEffort;
  const targetModelId = requestedModelId ?? input.currentModelId;
  if ((!modelChanged && !reasoningEffortChanged) || targetModelId === undefined) {
    return Effect.succeed(input.currentModelId);
  }
  const reasoningMeta =
    reasoningProvided && reasoningEffort !== undefined ? { reasoningEffort } : undefined;
  // When reasoning was explicitly provided but invalid (normalize => undefined), we deliberately
  // send no meta so the invalid value is dropped rather than forwarded. When reasoning was not
  // provided at all, we also send no meta, but we only reach this call when the model itself
  // changed - an omitted reasoning preference must not be treated as an explicit clear of the
  // CLI-advertised default (e.g. Extra High) on same-model reselections.
  return input.runtime
    .setSessionModel(targetModelId, reasoningMeta)
    .pipe(Effect.mapError(input.mapError), Effect.as(targetModelId));
}
