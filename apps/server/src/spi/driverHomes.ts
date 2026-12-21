/**
 * driverHomes — the owned, typed "where is this provider's config home"
 * capability. `usage/**` (transcript scanning) and `zerops/**` (a sign-in's
 * scratch home) need to know where the Claude / Codex CLIs keep their config, but that
 * resolution is filesystem/home-dir knowledge that belongs to the ported
 * drivers (`provider/Drivers/ClaudeHome.ts`, `provider/Drivers/CodexHomeLayout.ts`).
 *
 * This module is the ONE place that imports those driver files. A port that
 * renames/removes a field this module reads fails type-checking here, not at
 * a random call site in `usage/` or `zerops/`.
 *
 * `CodexHomeLayout` below is an OWNED structural mirror of the identically-named
 * interface in `provider/Drivers/CodexHomeLayout.ts` — not a re-export. If the
 * driver's shape drifts (a field renamed, narrowed, or dropped), the
 * assignment inside `codexHomeLayout` stops type-checking right here.
 *
 * @module driverHomes
 */
import type {
  ClaudeSettings,
  CodexSettings,
  ProviderDriverKind,
  ProviderInstanceConfig,
  ProviderInstanceConfigMap,
  ServerSettings,
} from "@t3tools/contracts";
import type * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";

import { resolveClaudeHomePath } from "../provider/Drivers/ClaudeHome.ts";
import {
  materializeCodexShadowHome,
  resolveCodexHomeLayout,
} from "../provider/Drivers/CodexHomeLayout.ts";
import { mergeProviderInstanceEnvironment } from "../provider/ProviderInstanceEnvironment.ts";
import { deriveProviderInstanceConfigMap } from "../provider/Layers/ProviderInstanceRegistryHydration.ts";

/**
 * The instances of `drivers` the provider registry runs, as it derives them from the settings:
 * every configured instance, and a driver's legacy settings only where no instance holds its
 * default slot. A home read here is one an agent runs in.
 */
export function runningInstanceConfigs(
  settings: Pick<ServerSettings, "providers" | "providerInstances">,
  drivers: ReadonlyArray<ProviderDriverKind>,
): ProviderInstanceConfigMap {
  return deriveProviderInstanceConfigMap(
    settings,
    drivers.map((driverKind) => ({ driverKind })),
  );
}

/**
 * The resolved location of a Codex "home" (config/session/auth directory)
 * pair. `sharedHomePath` is the directory Codex's own CLI reads/writes;
 * `effectiveHomePath` is only set in "authOverlay" mode, where a private
 * shadow directory holds `auth.json` separately from the shared directory
 * (see `provider/Drivers/CodexHomeLayout.ts` for why).
 */
export interface CodexHomeLayout {
  readonly mode: "direct" | "authOverlay";
  readonly sharedHomePath: string;
  readonly effectiveHomePath: string | undefined;
  readonly continuationKey: string;
}

/** Resolves the directory the Claude CLI reads its config from. */
export function claudeHomePath(
  config: Pick<ClaudeSettings, "homePath">,
): Effect.Effect<string, never, Path.Path> {
  return resolveClaudeHomePath(config);
}

/** Resolves where the Codex CLI's config/session directory pair lives. */
export function codexHomeLayout(
  config: CodexSettings,
): Effect.Effect<CodexHomeLayout, never, Path.Path> {
  return resolveCodexHomeLayout(config);
}

/**
 * Lays an `authOverlay` layout's shadow home over its shared one: every
 * shared entry linked, `auth.json` the shadow's own.
 */
export function codexShadowHome(
  layout: CodexHomeLayout,
): Effect.Effect<void, Error, FileSystem.FileSystem | Path.Path> {
  return materializeCodexShadowHome(layout);
}

/**
 * The environment a provider instance's CLI runs with: the host environment
 * with the instance's own variables (`CODEX_HOME`, `CLAUDE_CONFIG_DIR`, ...)
 * laid over it, last value winning.
 */
export function providerInstanceEnvironment(
  environment: ProviderInstanceConfig["environment"],
  baseEnv?: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  return mergeProviderInstanceEnvironment(environment, baseEnv);
}
