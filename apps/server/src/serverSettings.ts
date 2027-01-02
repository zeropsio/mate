/**
 * ServerSettings - Server-authoritative settings service.
 *
 * Owns persistence, validation, and change notification of settings that affect
 * server-side behavior (binary paths, streaming mode, custom models).
 *
 * Follows the same pattern as `keybindings.ts`: JSON file + Cache + PubSub +
 * Semaphore + scoped native watchers for concurrency and external edit detection.
 *
 * @module ServerSettings
 */
// @effect-diagnostics nodeBuiltinImport:off -- native watch acquisition exposes attachment readiness.
import * as NodeFS from "node:fs";
import {
  DEFAULT_SERVER_SETTINGS,
  type ProviderInstanceConfig,
  type ProviderInstanceEnvironmentVariable,
  type UsageLimitSourceConfig,
  defaultInstanceIdForDriver,
  ProviderDriverKind,
  providerDriverSettingsSchema,
  ProviderInstanceId,
  ServerSettings,
  ServerSettingsError,
  type ServerSettingsEditRefused,
  type ServerSettingsUpdate,
  type ServerSettingsWrite,
} from "@t3tools/contracts";
import * as Cache from "effect/Cache";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Equal from "effect/Equal";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import { writeFileStringAtomically } from "./atomicWrite.ts";
import { resolveSymlinkTarget } from "@t3tools/shared/symlink";
import * as ServerConfig from "./config.ts";
import { type DeepPartial, deepMerge } from "@t3tools/shared/Struct";
import { fromJsonStringPretty, fromLenientJson } from "@t3tools/shared/schemaJson";
import { applyServerSettingsWrite } from "@t3tools/shared/serverSettingsEdits";
import * as ServerSecretStore from "./auth/ServerSecretStore.ts";
import {
  maskSecretSettings,
  restoreSecretSettings,
  SECRET_SETTING_MASK,
} from "./serverSettingsSecrets.ts";

const decodeSettingsFileJson = Schema.decodeUnknownOption(fromLenientJson(Schema.Unknown));
const encodeSettingsFileJson = Schema.encodeEffect(fromJsonStringPretty(Schema.Unknown));
const encodeServerSettings = Schema.encodeEffect(ServerSettings);
const encodeServerSettingsJson = Schema.encodeUnknownEffect(fromJsonStringPretty(ServerSettings));
const decodeServerSettings = Schema.decodeUnknownEffect(ServerSettings);

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * Fold the legacy in-config `enabled` flag into the envelope-level
 * `ProviderInstanceConfig.enabled` and strip it from the config blob, so
 * explicit provider instances carry exactly one enabled flag. Old settings
 * files can hold both flags with conflicting values; an explicit false on
 * either side wins so a user's disable is never silently undone. Runs on
 * every load and update — the file converges on the next write.
 */
const foldProviderInstanceEnabledFlags = (settings: ServerSettings): ServerSettings => {
  let changed = false;
  const providerInstances: Record<string, ProviderInstanceConfig> = {};
  for (const [instanceId, instance] of Object.entries(settings.providerInstances)) {
    const config = instance.config;
    // Only fold boolean flags: a malformed `enabled` (e.g. `"false"`) must
    // stay in the blob so driver schema validation flags it instead of the
    // fold silently repairing the config.
    if (
      config === null ||
      typeof config !== "object" ||
      Array.isArray(config) ||
      typeof (config as { readonly enabled?: unknown }).enabled !== "boolean"
    ) {
      providerInstances[instanceId] = instance;
      continue;
    }
    const { enabled: configEnabled, ...restConfig } = config as Record<string, unknown> & {
      readonly enabled: boolean;
    };
    const resolved =
      instance.enabled === false || configEnabled === false
        ? false
        : (instance.enabled ?? configEnabled);
    changed = true;
    providerInstances[instanceId] = {
      ...instance,
      enabled: resolved,
      config: restConfig,
    } satisfies ProviderInstanceConfig;
  }
  if (!changed) {
    return settings;
  }
  return {
    ...settings,
    providerInstances: providerInstances as ServerSettings["providerInstances"],
  };
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Beside `settings.json`: the file as it was before its `providers` moved. */
const BEFORE_PROVIDER_INSTANCES_SUFFIX = ".before-provider-instances";

/**
 * A settings file from before provider instances kept each driver's settings in `providers.<kind>`.
 * The same file with them as each driver's default instance, an instance already in that slot kept
 * as it is; null where the file has no such key. The values are moved unread, so one a driver
 * refuses fails that agent alone.
 */
export const movedLegacyProviderSettings = (
  file: unknown,
): Readonly<Record<string, unknown>> | null => {
  if (!isRecord(file) || !Object.hasOwn(file, "providers")) return null;
  const { providers, ...rest } = file;
  const providerInstances: Record<string, unknown> = isRecord(file.providerInstances)
    ? { ...file.providerInstances }
    : {};
  for (const [kind, config] of Object.entries(isRecord(providers) ? providers : {})) {
    if (providerDriverSettingsSchema(kind) === undefined || !isRecord(config)) continue;
    if (Object.keys(config).length === 0) continue;
    providerInstances[defaultInstanceIdForDriver(ProviderDriverKind.make(kind))] ??= {
      driver: kind,
      config,
    };
  }
  return { ...rest, providerInstances };
};

const normalizeServerSettings = (
  settings: ServerSettings,
): Effect.Effect<ServerSettings, ServerSettingsError> =>
  encodeServerSettings(settings).pipe(
    Effect.flatMap(decodeServerSettings),
    Effect.map(foldProviderInstanceEnabledFlags),
    Effect.mapError(
      (cause) =>
        new ServerSettingsError({
          settingsPath: "<memory>",
          operation: "normalize",
          cause,
        }),
    ),
  );

function providerEnvironmentSecretName(input: {
  readonly instanceId: string;
  readonly name: string;
}): string {
  return `provider-env-${Buffer.from(input.instanceId, "utf8").toString("base64url")}-${Buffer.from(input.name, "utf8").toString("base64url")}`;
}

/**
 * On disk the hub key is replaced by `SECRET_SETTING_MASK` and the real value
 * lives in this secret, mirroring provider environment secrets.
 */
function usageLimitSourceSecretName(sourceId: string): string {
  return `usage-limit-source-${Buffer.from(sourceId, "utf8").toString("base64url")}`;
}

function redactProviderEnvironmentVariable(
  variable: ProviderInstanceEnvironmentVariable,
): ProviderInstanceEnvironmentVariable {
  if (!variable.sensitive) {
    const { valueRedacted: _omit, ...rest } = variable;
    return rest;
  }
  return {
    ...variable,
    value: "",
    ...(variable.value.length > 0 || variable.valueRedacted ? { valueRedacted: true } : {}),
  };
}

/** The settings copy every client receives, whatever its role. */
export function redactServerSettingsForClient(settings: ServerSettings): ServerSettings {
  const masked = maskSecretSettings(settings);
  // An environment variable is secret by its own `sensitive` flag, which the person sets per entry.
  const providerInstances = Object.fromEntries(
    Object.entries(masked.providerInstances).map(([instanceId, instance]) => [
      instanceId,
      instance.environment
        ? {
            ...instance,
            environment: instance.environment.map(redactProviderEnvironmentVariable),
          }
        : instance,
    ]),
  );
  return { ...masked, providerInstances };
}

type DecideSettingsWrite<A, E> = (
  current: Effect.Effect<ServerSettings, ServerSettingsError>,
) => Effect.Effect<readonly [ServerSettingsWrite | null, A], E>;

/** `updateSettings` as a write decided beforehand: a patch fits whatever the settings hold. */
const patchThrough =
  (updateSettingsFrom: ServerSettingsService["Service"]["updateSettingsFrom"]) =>
  (patch: ServerSettingsUpdate): Effect.Effect<ServerSettings, ServerSettingsError> =>
    updateSettingsFrom(() => Effect.succeed([{ patch }, undefined])).pipe(
      Effect.map(([settings]) => settings),
      Effect.catchTags({ ServerSettingsEditRefused: Effect.die }),
    );

export class ServerSettingsService extends Context.Service<
  ServerSettingsService,
  {
    /** Start the settings runtime and attach file watching. */
    readonly start: Effect.Effect<void, ServerSettingsError>;

    /** Await settings runtime readiness. */
    readonly ready: Effect.Effect<void, ServerSettingsError>;

    /** Read the current settings. */
    readonly getSettings: Effect.Effect<ServerSettings, ServerSettingsError>;

    /** Patch settings and persist. Returns the new full settings object. */
    readonly updateSettings: (
      patch: ServerSettingsUpdate,
    ) => Effect.Effect<ServerSettings, ServerSettingsError>;

    /**
     * Decide a write from the settings as they are and make it, with no other write in between.
     * `null` writes nothing. Returns the settings after it and the decision's own value.
     */
    readonly updateSettingsFrom: <A, E = never>(
      decide: DecideSettingsWrite<A, E>,
    ) => Effect.Effect<
      readonly [ServerSettings, A],
      ServerSettingsError | ServerSettingsEditRefused | E
    >;

    /**
     * The settings kept while the file does not parse go no further: another organization's Mate
     * goes by none of them. Nothing where the file parses.
     */
    readonly forgetUnparsed: Effect.Effect<void, ServerSettingsError>;

    /** Stream of settings change events. */
    readonly streamChanges: Stream.Stream<ServerSettings>;

    /**
     * Acquire a settings change subscription synchronously in the current
     * fiber. Use this before reading a snapshot when changes between the
     * snapshot and a lazily started stream must not be lost.
     */
    readonly subscribeChanges: Effect.Effect<Stream.Stream<ServerSettings>, never, Scope.Scope>;
  }
>()("t3/serverSettings/ServerSettingsService") {
  /** @deprecated Import and use `layerTest` from this module. */
  static readonly layerTest = (overrides: DeepPartial<ServerSettings> = {}) => layerTest(overrides);
}

const makeTest = (overrides: DeepPartial<ServerSettings> = {}) =>
  Effect.gen(function* () {
    const { automaticGitFetchInterval, ...overridesForMerge } = overrides;
    const merged = deepMerge(DEFAULT_SERVER_SETTINGS, overridesForMerge);
    const initialSettings = yield* normalizeServerSettings({
      ...merged,
      ...(automaticGitFetchInterval !== undefined
        ? { automaticGitFetchInterval: automaticGitFetchInterval as Duration.Duration }
        : {}),
    });
    const currentSettingsRef = yield* Ref.make<ServerSettings>(initialSettings);
    const updateSettingsFrom: ServerSettingsService["Service"]["updateSettingsFrom"] = (decide) =>
      Effect.gen(function* () {
        const current = yield* Ref.get(currentSettingsRef);
        const [write, answer] = yield* decide(Effect.succeed(current));
        if (write === null) return [current, answer] as const;
        const next = yield* normalizeServerSettings(
          yield* Effect.fromResult(applyServerSettingsWrite(current, write)),
        );
        yield* Ref.set(currentSettingsRef, next);
        return [next, answer] as const;
      });

    return {
      start: Effect.void,
      ready: Effect.void,
      getSettings: Ref.get(currentSettingsRef),
      updateSettings: patchThrough(updateSettingsFrom),
      updateSettingsFrom,
      forgetUnparsed: Effect.void,
      streamChanges: Stream.empty,
      subscribeChanges: Effect.succeed(Stream.empty),
    } satisfies ServerSettingsService["Service"];
  });

export const layerTest = (overrides: DeepPartial<ServerSettings> = {}) =>
  Layer.effect(ServerSettingsService, makeTest(overrides));

const ServerSettingsJson = fromLenientJson(ServerSettings);
const decodeServerSettingsJsonExit = Schema.decodeUnknownExit(ServerSettingsJson);
// Values under these keys are compared as a whole — never stripped field-by-field.
const ATOMIC_SETTINGS_KEYS: ReadonlySet<string> = new Set([
  "backgroundActivity",
  "automaticGitFetchInterval",
]);

function stripDefaultServerSettings(current: unknown, defaults: unknown): unknown | undefined {
  if (Array.isArray(current) || Array.isArray(defaults)) {
    return Equal.equals(current, defaults) ? undefined : current;
  }

  if (
    current !== null &&
    defaults !== null &&
    typeof current === "object" &&
    typeof defaults === "object"
  ) {
    const currentRecord = current as Record<string, unknown>;
    const defaultsRecord = defaults as Record<string, unknown>;
    const next: Record<string, unknown> = {};

    for (const key of Object.keys(currentRecord)) {
      if (ATOMIC_SETTINGS_KEYS.has(key)) {
        if (!Equal.equals(currentRecord[key], defaultsRecord[key])) {
          next[key] = currentRecord[key];
        }
      } else {
        const stripped = stripDefaultServerSettings(currentRecord[key], defaultsRecord[key]);
        if (stripped !== undefined) {
          next[key] = stripped;
        }
      }
    }

    return Object.keys(next).length > 0 ? next : undefined;
  }

  return Object.is(current, defaults) ? undefined : current;
}

const make = Effect.gen(function* () {
  const { settingsPath } = yield* ServerConfig.ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const pathService = yield* Path.Path;
  const secretStore = yield* ServerSecretStore.ServerSecretStore;
  const writeSemaphore = yield* Semaphore.make(1);
  const cacheKey = "settings" as const;
  const changesPubSub = yield* PubSub.unbounded<ServerSettings>();
  const startedRef = yield* Ref.make(false);
  const startedDeferred = yield* Deferred.make<void, ServerSettingsError>();
  const watcherScope = yield* Scope.make("sequential");
  yield* Effect.addFinalizer(() => Scope.close(watcherScope, Exit.void));

  const emitChange = (settings: ServerSettings) =>
    PubSub.publish(changesPubSub, settings).pipe(Effect.asVoid);

  const readConfigExists = fs.exists(settingsPath).pipe(
    Effect.mapError(
      (cause) =>
        new ServerSettingsError({
          settingsPath,
          operation: "check-exists",
          cause,
        }),
    ),
  );

  const readRawConfig = fs.readFileString(settingsPath).pipe(
    Effect.mapError(
      (cause) =>
        new ServerSettingsError({
          settingsPath,
          operation: "read-file",
          cause,
        }),
    ),
  );

  // A file that still holds `providers` is moved where it is read, so one its person repairs while
  // the Mate runs is moved too. A file that does not parse is left for its person to repair.
  const readMovedConfig = Effect.gen(function* () {
    const raw = yield* readRawConfig;
    const moved = Option.map(decodeSettingsFileJson(raw), movedLegacyProviderSettings);
    if (Option.isNone(moved) || moved.value === null) return raw;
    const { value } = moved;
    const contents = yield* Effect.gen(function* () {
      const text = `${yield* encodeSettingsFileJson(value)}\n`;
      yield* fs.copyFile(settingsPath, `${settingsPath}${BEFORE_PROVIDER_INSTANCES_SUFFIX}`);
      yield* writeFileStringAtomically({
        filePath: settingsPath,
        contents: text,
      });
      return text;
    }).pipe(
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.provideService(Path.Path, pathService),
      Effect.mapError(
        (cause) => new ServerSettingsError({ settingsPath, operation: "write-file", cause }),
      ),
    );
    yield* Effect.logInfo("moved the settings file's providers into provider instances", {
      path: settingsPath,
    });
    return contents;
  });

  /** What the file last said while it parsed; it holds while the file does not. */
  let lastParsed: ServerSettings | undefined;

  const loadSettingsFromDisk = Effect.gen(function* () {
    let settings = DEFAULT_SERVER_SETTINGS;
    let parseFailure = Option.none<unknown>();

    if (yield* readConfigExists) {
      const raw = yield* readMovedConfig;
      const decoded = decodeServerSettingsJsonExit(raw);
      if (decoded._tag === "Failure") {
        parseFailure = Option.some(Cause.squash(decoded.cause));
        yield* Effect.logWarning(
          "failed to parse settings.json, keeping the last settings that parsed, or defaults",
          {
            path: settingsPath,
            issues: Cause.pretty(decoded.cause),
            cause: decoded.cause,
          },
        );
        if (lastParsed !== undefined) return { settings: lastParsed, parseFailure };
      } else {
        settings = { ...decoded.value, writtenPersona: decoded.value.writtenPersona ?? null };
      }
    }

    const loaded = foldProviderInstanceEnabledFlags(settings);
    if (Option.isNone(parseFailure)) lastParsed = loaded;
    return { settings: loaded, parseFailure };
  });

  // A failed read is not kept: the next read retries instead of replaying the failure.
  const settingsCache = yield* Cache.makeWith((_key: typeof cacheKey) => loadSettingsFromDisk, {
    capacity: 1,
    timeToLive: (exit) => (Exit.isSuccess(exit) ? Duration.infinity : Duration.zero),
  });

  const forgetUnparsed = writeSemaphore.withPermits(1)(
    Effect.gen(function* () {
      const held = yield* reloadSettings;
      if (Option.isNone(held.parseFailure) || lastParsed === undefined) return;
      lastParsed = undefined;
      yield* emitChange((yield* reloadSettings).settings);
    }),
  );

  const getSettingsFromCache = Cache.get(settingsCache, cacheKey).pipe(
    Effect.map((loaded) => loaded.settings),
  );
  const reloadSettings = Cache.invalidate(settingsCache, cacheKey).pipe(
    Effect.andThen(Cache.get(settingsCache, cacheKey)),
  );

  const materializeProviderEnvironmentSecrets = (
    settings: ServerSettings,
  ): Effect.Effect<ServerSettings, ServerSettingsError> =>
    Effect.gen(function* () {
      const providerInstances: Record<string, ProviderInstanceConfig> = {
        ...settings.providerInstances,
      };
      for (const [instanceId, instance] of Object.entries(settings.providerInstances)) {
        if (!instance.environment) continue;
        const environment: ProviderInstanceEnvironmentVariable[] = [];
        for (const variable of instance.environment) {
          if (!variable.sensitive || !variable.valueRedacted) {
            environment.push(variable);
            continue;
          }
          const secret = yield* secretStore
            .get(providerEnvironmentSecretName({ instanceId, name: variable.name }))
            .pipe(
              Effect.mapError(
                (cause) =>
                  new ServerSettingsError({
                    settingsPath,
                    operation: "read-secret",
                    providerInstanceId: instanceId,
                    environmentVariable: variable.name,
                    cause,
                  }),
              ),
            );
          environment.push({
            ...variable,
            value: Option.isSome(secret) ? textDecoder.decode(secret.value) : "",
          });
        }
        providerInstances[instanceId] = {
          ...instance,
          environment,
        } satisfies ProviderInstanceConfig;
      }
      const usageLimitSources: Record<string, UsageLimitSourceConfig> = {};
      for (const [sourceId, source] of Object.entries(settings.usageLimitSources)) {
        if (source.managementKey !== SECRET_SETTING_MASK) {
          usageLimitSources[sourceId] = source;
          continue;
        }
        const secret = yield* secretStore
          .get(usageLimitSourceSecretName(sourceId))
          .pipe(
            Effect.mapError(
              (cause) => new ServerSettingsError({ settingsPath, operation: "read-secret", cause }),
            ),
          );
        usageLimitSources[sourceId] = {
          ...source,
          managementKey: Option.isSome(secret) ? textDecoder.decode(secret.value) : "",
        };
      }
      return {
        ...settings,
        providerInstances: providerInstances as ServerSettings["providerInstances"],
        usageLimitSources: usageLimitSources as ServerSettings["usageLimitSources"],
      };
    });

  const materializeChanges = (changes: Stream.Stream<ServerSettings>) =>
    changes.pipe(
      Stream.mapEffect((settings) =>
        materializeProviderEnvironmentSecrets(settings).pipe(
          Effect.catch((error: ServerSettingsError) =>
            Effect.logWarning("failed to materialize provider environment secrets", {
              operation: error.operation,
              providerInstanceId: error.providerInstanceId,
              environmentVariable: error.environmentVariable,
              cause: error.cause,
            }).pipe(Effect.as(settings)),
          ),
        ),
      ),
    );

  type SecretChange = {
    readonly secretName: string;
    readonly providerInstanceId?: string;
    readonly environmentVariable?: string;
  } & (
    | { readonly kind: "write"; readonly value: Uint8Array }
    | { readonly kind: "remove"; readonly operation: "remove-secret" | "remove-stale-secret" }
  );

  const persistProviderEnvironmentSecrets = (current: ServerSettings, next: ServerSettings) =>
    Effect.sync(() => {
      const providerInstances: Record<string, ProviderInstanceConfig> = {
        ...next.providerInstances,
      };
      const changes: SecretChange[] = [];

      const nextSecretKeys = new Set<string>();
      const removals = new Map<string, SecretChange>();
      for (const [instanceId, instance] of Object.entries(next.providerInstances)) {
        if (!instance.environment) continue;
        const environment: ProviderInstanceEnvironmentVariable[] = [];
        for (const variable of instance.environment) {
          const secretName = providerEnvironmentSecretName({ instanceId, name: variable.name });
          if (!variable.sensitive) {
            removals.set(secretName, {
              kind: "remove",
              secretName,
              operation: "remove-secret",
              providerInstanceId: instanceId,
              environmentVariable: variable.name,
            });
            environment.push(redactProviderEnvironmentVariable(variable));
            continue;
          }

          if (variable.valueRedacted || variable.value.length > 0) nextSecretKeys.add(secretName);
          // Match the provider environment's last-value-wins behavior for duplicate names.
          const previous = variable.valueRedacted
            ? current.providerInstances[ProviderInstanceId.make(instanceId)]?.environment?.findLast(
                (entry) => entry.name === variable.name,
              )
            : undefined;
          const inlineValue =
            previous?.sensitive && !previous.valueRedacted && previous.value.length > 0
              ? previous.value
              : undefined;
          const value = inlineValue ?? variable.value;
          if (!variable.valueRedacted || inlineValue !== undefined) {
            if (value.length > 0) {
              changes.push({
                kind: "write",
                secretName,
                value: textEncoder.encode(value),
                providerInstanceId: instanceId,
                environmentVariable: variable.name,
              });
              environment.push({ ...variable, value: "", valueRedacted: true });
            } else {
              removals.set(secretName, {
                kind: "remove",
                secretName,
                operation: "remove-secret",
                providerInstanceId: instanceId,
                environmentVariable: variable.name,
              });
              const { valueRedacted: _omit, ...rest } = variable;
              environment.push(rest);
            }
            continue;
          }

          environment.push(redactProviderEnvironmentVariable(variable));
        }
        providerInstances[instanceId] = {
          ...instance,
          environment,
        } satisfies ProviderInstanceConfig;
      }

      for (const removal of removals.values()) {
        if (!nextSecretKeys.has(removal.secretName)) changes.push(removal);
      }

      for (const [instanceId, instance] of Object.entries(current.providerInstances)) {
        for (const variable of instance.environment ?? []) {
          if (!variable.sensitive) continue;
          const secretName = providerEnvironmentSecretName({ instanceId, name: variable.name });
          if (nextSecretKeys.has(secretName) || removals.has(secretName)) continue;
          changes.push({
            kind: "remove",
            secretName,
            operation: "remove-stale-secret",
            providerInstanceId: instanceId,
            environmentVariable: variable.name,
          });
        }
      }

      const usageLimitSources: Record<string, UsageLimitSourceConfig> = {};
      for (const [sourceId, source] of Object.entries(next.usageLimitSources)) {
        const secretName = usageLimitSourceSecretName(sourceId);
        if (source.managementKey === SECRET_SETTING_MASK) {
          usageLimitSources[sourceId] = source;
          continue;
        }
        if (source.managementKey.length === 0) {
          changes.push({ kind: "remove", secretName, operation: "remove-secret" });
          usageLimitSources[sourceId] = source;
          continue;
        }
        changes.push({
          kind: "write",
          secretName,
          value: textEncoder.encode(source.managementKey),
        });
        usageLimitSources[sourceId] = { ...source, managementKey: SECRET_SETTING_MASK };
      }
      for (const sourceId of Object.keys(current.usageLimitSources)) {
        if (sourceId in next.usageLimitSources) continue;
        changes.push({
          kind: "remove",
          secretName: usageLimitSourceSecretName(sourceId),
          operation: "remove-stale-secret",
        });
      }

      return {
        settings: {
          ...next,
          providerInstances: providerInstances as ServerSettings["providerInstances"],
          usageLimitSources: usageLimitSources as ServerSettings["usageLimitSources"],
        },
        changes,
      };
    });

  const writeSettingsAtomically = Effect.fnUntraced(
    function* (settings: ServerSettings) {
      const sparseSettingsJson = yield* encodeServerSettingsJson(
        stripDefaultServerSettings(settings, DEFAULT_SERVER_SETTINGS) ?? {},
      );

      return yield* writeFileStringAtomically({
        filePath: settingsPath,
        contents: `${sparseSettingsJson}\n`,
      }).pipe(
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.provideService(Path.Path, pathService),
      );
    },
    Effect.mapError(
      (cause) =>
        new ServerSettingsError({
          settingsPath,
          operation: "write-file",
          cause,
        }),
    ),
  );

  const rollbackProviderEnvironmentSecretWrites = (
    writes: ReadonlyArray<{
      readonly secretName: string;
      readonly previousValue: Option.Option<Uint8Array>;
      readonly providerInstanceId?: string;
      readonly environmentVariable?: string;
    }>,
  ) =>
    Effect.forEach(
      writes.toReversed(),
      (write) =>
        (Option.isSome(write.previousValue)
          ? secretStore.set(write.secretName, write.previousValue.value)
          : secretStore.remove(write.secretName)
        ).pipe(
          Effect.catch((cause) =>
            Effect.logWarning("failed to roll back provider environment secret", {
              providerInstanceId: write.providerInstanceId,
              environmentVariable: write.environmentVariable,
              cause,
            }),
          ),
        ),
      { discard: true },
    );

  const applyProviderEnvironmentSecretChanges = (changes: ReadonlyArray<SecretChange>) => {
    const applied: Array<{
      readonly secretName: string;
      readonly previousValue: Option.Option<Uint8Array>;
      readonly providerInstanceId?: string;
      readonly environmentVariable?: string;
    }> = [];
    const rollback = Effect.suspend(() => rollbackProviderEnvironmentSecretWrites(applied));
    return Effect.forEach(
      changes,
      (change) =>
        Effect.gen(function* () {
          const previousValue = yield* secretStore.get(change.secretName).pipe(
            Effect.mapError(
              (cause) =>
                new ServerSettingsError({
                  settingsPath,
                  operation: "read-secret",
                  providerInstanceId: change.providerInstanceId,
                  environmentVariable: change.environmentVariable,
                  cause,
                }),
            ),
          );
          // A store operation may mutate before reporting an error (for example chmod after rename).
          applied.push({ ...change, previousValue });
          yield* (
            change.kind === "write"
              ? secretStore.set(change.secretName, change.value)
              : secretStore.remove(change.secretName)
          ).pipe(
            Effect.mapError(
              (cause) =>
                new ServerSettingsError({
                  settingsPath,
                  operation: change.kind === "write" ? "write-secret" : change.operation,
                  providerInstanceId: change.providerInstanceId,
                  environmentVariable: change.environmentVariable,
                  cause,
                }),
            ),
          );
        }),
      { discard: true },
    ).pipe(
      Effect.tapError(() => rollback),
      Effect.as(rollback),
    );
  };

  const updateSettingsFrom: ServerSettingsService["Service"]["updateSettingsFrom"] = (decide) =>
    writeSemaphore.withPermits(1)(
      Effect.gen(function* () {
        // Read the file again: an external edit since the last read must not be reverted, and a
        // file that fails to decode stays on disk for the user to repair instead of being
        // replaced by defaults plus this patch.
        const { settings: current, parseFailure } = yield* reloadSettings;
        if (Option.isSome(parseFailure)) {
          return yield* new ServerSettingsError({
            settingsPath,
            operation: "read-file",
            cause: parseFailure.value,
          });
        }
        const held = materializeProviderEnvironmentSecrets(current);
        const [write, answer] = yield* decide(held);
        if (write === null) return [yield* held, answer] as const;
        const updated = restoreSecretSettings(
          yield* Effect.fromResult(applyServerSettingsWrite(current, write)),
          current,
        );
        const persisted = yield* persistProviderEnvironmentSecrets(current, updated);
        const next = yield* normalizeServerSettings(persisted.settings);
        const materialized = yield* Effect.uninterruptibleMask(() =>
          Effect.gen(function* () {
            const rollbackSecretChanges = yield* applyProviderEnvironmentSecretChanges(
              persisted.changes,
            );
            const materializedExit = yield* Effect.exit(
              materializeProviderEnvironmentSecrets(next),
            );
            if (Exit.isFailure(materializedExit)) {
              yield* rollbackSecretChanges;
              return yield* Effect.failCause(materializedExit.cause);
            }
            const writeExit = yield* Effect.exit(writeSettingsAtomically(next));
            if (Exit.isFailure(writeExit)) {
              yield* rollbackSecretChanges;
              return yield* Effect.failCause(writeExit.cause);
            }
            return materializedExit.value;
          }),
        );
        lastParsed = next;
        yield* Cache.set(settingsCache, cacheKey, { settings: next, parseFailure: Option.none() });
        yield* emitChange(next);
        return [materialized, answer] as const;
      }),
    );

  const revalidateAndEmit = writeSemaphore.withPermits(1)(
    Effect.gen(function* () {
      const { settings, parseFailure } = yield* reloadSettings;
      // Nothing changed while the file does not parse: its repair brings the next event.
      if (Option.isSome(parseFailure)) return;
      yield* emitChange(settings);
    }),
  );

  const attachFileWatcher = (
    filePath: string,
    scope: Scope.Scope,
    changes: Queue.Queue<void, ServerSettingsError>,
  ) => {
    const directory = pathService.dirname(filePath);
    const fileName = pathService.basename(filePath);
    const resolvedFilePath = pathService.resolve(filePath);
    return Effect.gen(function* () {
      const watcher = yield* Effect.acquireRelease(
        Effect.try({
          try: () =>
            NodeFS.watch(directory, (_event, name) => {
              if (
                name !== null &&
                (name === fileName ||
                  name === filePath ||
                  pathService.resolve(directory, name) === resolvedFilePath)
              )
                Queue.offerUnsafe(changes, undefined);
            }),
          catch: (cause) =>
            new ServerSettingsError({ settingsPath, operation: "watch-file", cause }),
        }),
        (watcher) => Effect.sync(() => watcher.close()),
      );
      watcher.on("error", (cause) =>
        Queue.failCauseUnsafe(
          changes,
          Cause.fail(new ServerSettingsError({ settingsPath, operation: "watch-file", cause })),
        ),
      );
    }).pipe(Scope.provide(scope));
  };

  const startWatcher = Effect.gen(function* () {
    const settingsDir = pathService.dirname(settingsPath);

    yield* fs.makeDirectory(settingsDir, { recursive: true }).pipe(
      Effect.mapError(
        (cause) =>
          new ServerSettingsError({
            settingsPath,
            operation: "prepare-directory",
            cause,
          }),
      ),
    );

    const revalidateAndEmitSafely = revalidateAndEmit.pipe(Effect.ignoreCause({ log: true }));

    // A symlinked settings file is rewritten in its destination's directory,
    // which a watch on the link's directory never sees. The link is resolved
    // again whenever it changes, so repointing it moves the watch along.
    const watchLinkTarget = Effect.gen(function* () {
      const linkTargetPath = yield* resolveSymlinkTarget(settingsPath).pipe(
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.provideService(Path.Path, pathService),
      );
      if (linkTargetPath === pathService.resolve(settingsPath)) {
        return Option.none<string>();
      }
      yield* fs
        .makeDirectory(pathService.dirname(linkTargetPath), { recursive: true })
        .pipe(Effect.ignore({ log: true }));
      return Option.some(linkTargetPath);
    }).pipe(Effect.orElseSucceed(() => Option.none<string>()));

    const changes = yield* Queue.unbounded<void, ServerSettingsError>();
    yield* Scope.addFinalizer(watcherScope, Queue.shutdown(changes));
    yield* attachFileWatcher(settingsPath, watcherScope, changes);
    let currentTarget = Option.none<string>();
    let targetScope: Scope.Closeable | undefined;
    const attachLinkTarget = Effect.gen(function* () {
      const target = yield* watchLinkTarget;
      if (Equal.equals(target, currentTarget)) return;
      if (targetScope !== undefined) yield* Scope.close(targetScope, Exit.void);
      if (Option.isSome(target)) {
        targetScope = yield* Scope.fork(watcherScope);
        yield* attachFileWatcher(target.value, targetScope, changes);
      } else targetScope = undefined;
      currentTarget = target;
    });
    yield* attachLinkTarget;

    // Debounce watch events so the file is fully written before we read it.
    // Editors emit multiple events per save (truncate, write, rename) and
    // `fs.watch` can fire before the content has been flushed to disk.
    const debouncedSettingsEvents = Stream.fromQueue(changes).pipe(
      Stream.debounce(Duration.millis(100)),
    );

    yield* Stream.runForEach(debouncedSettingsEvents, () =>
      attachLinkTarget.pipe(Effect.andThen(revalidateAndEmitSafely)),
    ).pipe(Effect.ignoreCause({ log: true }), Effect.forkIn(watcherScope), Effect.asVoid);
  });

  const start = Effect.gen(function* () {
    const shouldStart = yield* Ref.modify(startedRef, (started) => [!started, true]);
    if (!shouldStart) {
      return yield* Deferred.await(startedDeferred);
    }

    const startup = Effect.gen(function* () {
      yield* startWatcher;
      yield* reloadSettings;
    });

    const startupExit = yield* Effect.exit(startup);
    if (startupExit._tag === "Failure") {
      yield* Deferred.failCause(startedDeferred, startupExit.cause).pipe(Effect.orDie);
      return yield* Effect.failCause(startupExit.cause);
    }

    yield* Deferred.succeed(startedDeferred, undefined).pipe(Effect.orDie);
  });

  return {
    start,
    ready: Deferred.await(startedDeferred),
    getSettings: getSettingsFromCache.pipe(Effect.flatMap(materializeProviderEnvironmentSecrets)),
    updateSettings: patchThrough(updateSettingsFrom),
    updateSettingsFrom,
    forgetUnparsed,
    get streamChanges() {
      return materializeChanges(Stream.fromPubSub(changesPubSub));
    },
    get subscribeChanges() {
      return PubSub.subscribe(changesPubSub).pipe(
        Effect.map((subscription) => materializeChanges(Stream.fromSubscription(subscription))),
      );
    },
  } satisfies ServerSettingsService["Service"];
});

export const layer = Layer.effect(ServerSettingsService, make);
