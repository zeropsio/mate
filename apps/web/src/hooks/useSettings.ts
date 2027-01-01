/**
 * Environment-scoped settings hooks.
 *
 * Abstracts the split between server-authoritative settings (persisted in
 * `settings.json` on the server, fetched via `server.getConfig`) and
 * client-only settings (persisted in localStorage).
 *
 * Live server settings always require an environment id. Primary-environment
 * access is intentionally named as such so environment-sensitive consumers
 * cannot silently read the wrong server's settings.
 */
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useAtomValue } from "@effect/atom-react";
import { type MateActionInput, pressFailureWords } from "@t3tools/client-runtime/data";
import {
  isAtomCommandInterrupted,
  mateCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  DEFAULT_SERVER_SETTINGS,
  type EnvironmentId,
  ServerSettings,
  type ServerSettingsPatch,
} from "@t3tools/contracts";
import {
  type ClientSettingsPatch,
  type ClientSettings,
  DEFAULT_CLIENT_SETTINGS,
  type UnifiedSettings,
} from "@t3tools/contracts/settings";
import { safeErrorLogAttributes } from "@t3tools/client-runtime/errors";
import { ensureLocalApi } from "~/localApi";
import { subscribeBrowserClientSettingsWrites } from "~/clientPersistenceStorage";
import * as Cause from "effect/Cause";
import * as Equal from "effect/Equal";
import { AsyncResult, Atom } from "effect/reactivity";
import * as Struct from "effect/Struct";
import { primaryServerSettingsAtom, serverEnvironment } from "~/state/server";
import { useEnvironment, usePrimaryEnvironment } from "~/state/environments";
import { useAtomCommand } from "~/state/use-atom-command";
import { useAccountEnvironments, useMateCommand } from "~/zerops/accountEnvironments";

const CLIENT_SETTINGS_PERSISTENCE_ERROR_SCOPE = "[CLIENT_SETTINGS]";

type UnifiedSettingsPatch = ServerSettingsPatch & ClientSettingsPatch;

const clientSettingsListeners = new Set<() => void>();
const clientSettingsHydrationListeners = new Set<() => void>();
let clientSettingsSnapshot = DEFAULT_CLIENT_SETTINGS;
let clientSettingsHydrated = false;
let clientSettingsHydrationPromise: Promise<void> | null = null;
let clientSettingsHydrationGeneration = 0;
let unsubscribeOtherTabClientSettings: (() => void) | null = null;

function emitClientSettingsChange() {
  for (const listener of clientSettingsListeners) {
    listener();
  }
}

function emitClientSettingsHydrationChange() {
  for (const listener of clientSettingsHydrationListeners) {
    listener();
  }
}

function getClientSettingsSnapshot(): ClientSettings {
  return clientSettingsSnapshot;
}

function replaceClientSettingsSnapshot(settings: ClientSettings): void {
  clientSettingsSnapshot = settings;
  emitClientSettingsChange();
}

function setClientSettingsHydrated(nextHydrated: boolean): void {
  if (clientSettingsHydrated === nextHydrated) {
    return;
  }
  clientSettingsHydrated = nextHydrated;
  emitClientSettingsHydrationChange();
}

function subscribeClientSettings(listener: () => void): () => void {
  clientSettingsListeners.add(listener);
  void hydrateClientSettings();
  return () => {
    clientSettingsListeners.delete(listener);
  };
}

export const timestampFormatAtom = Atom.make((get) => {
  get.addFinalizer(
    subscribeClientSettings(() => get.setSelf(clientSettingsSnapshot.timestampFormat)),
  );
  return clientSettingsSnapshot.timestampFormat;
});

function getClientSettingsHydratedSnapshot(): boolean {
  return clientSettingsHydrated;
}

function subscribeClientSettingsHydration(listener: () => void): () => void {
  clientSettingsHydrationListeners.add(listener);
  void hydrateClientSettings();
  return () => {
    clientSettingsHydrationListeners.delete(listener);
  };
}

async function hydrateClientSettings(): Promise<void> {
  if (clientSettingsHydrated) {
    return;
  }
  if (clientSettingsHydrationPromise) {
    return clientSettingsHydrationPromise;
  }

  const hydrationGeneration = clientSettingsHydrationGeneration;
  const nextHydration = (async () => {
    try {
      const persistedSettings = await ensureLocalApi().persistence.getClientSettings();
      if (hydrationGeneration !== clientSettingsHydrationGeneration) {
        return;
      }
      if (persistedSettings) {
        replaceClientSettingsSnapshot({ ...DEFAULT_CLIENT_SETTINGS, ...persistedSettings });
      }
      // Each write stores everything this tab holds that differs from the defaults: one still
      // holding what another tab replaced would put the old values back.
      unsubscribeOtherTabClientSettings ??= subscribeBrowserClientSettingsWrites(
        refreshClientSettingsFromOtherTab,
      );
    } catch (error) {
      console.error(`${CLIENT_SETTINGS_PERSISTENCE_ERROR_SCOPE} hydrate failed`, {
        operation: "hydrate",
        ...safeErrorLogAttributes(error),
      });
    } finally {
      if (hydrationGeneration === clientSettingsHydrationGeneration) {
        setClientSettingsHydrated(true);
      }
    }
  })();

  const hydrationPromise = nextHydration.finally(() => {
    if (clientSettingsHydrationPromise === hydrationPromise) {
      clientSettingsHydrationPromise = null;
    }
  });
  clientSettingsHydrationPromise = hydrationPromise;

  return clientSettingsHydrationPromise;
}

function refreshClientSettingsFromOtherTab(): void {
  void ensureLocalApi()
    .persistence.getClientSettings()
    .then((persistedSettings) => {
      if (persistedSettings) {
        replaceClientSettingsSnapshot({ ...DEFAULT_CLIENT_SETTINGS, ...persistedSettings });
      }
    })
    .catch((error) => {
      console.error(`${CLIENT_SETTINGS_PERSISTENCE_ERROR_SCOPE} refresh failed`, {
        operation: "refresh",
        ...safeErrorLogAttributes(error),
      });
    });
}

function persistClientSettings(settings: ClientSettings): void {
  replaceClientSettingsSnapshot(settings);
  void ensureLocalApi()
    .persistence.setClientSettings(settings)
    .catch((error) => {
      console.error(`${CLIENT_SETTINGS_PERSISTENCE_ERROR_SCOPE} persist failed`, {
        operation: "persist",
        ...safeErrorLogAttributes(error),
      });
    });
}

// ── Key sets for routing patches ─────────────────────────────────────

const SERVER_SETTINGS_KEYS = new Set<string>(Struct.keys(ServerSettings.fields));

function splitPatch(patch: UnifiedSettingsPatch): {
  serverPatch: ServerSettingsPatch;
  clientPatch: ClientSettingsPatch;
} {
  const serverPatch: Record<string, unknown> = {};
  const clientPatch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (SERVER_SETTINGS_KEYS.has(key)) {
      serverPatch[key] = value;
    } else {
      clientPatch[key] = value;
    }
  }
  return {
    serverPatch: serverPatch as ServerSettingsPatch,
    clientPatch: clientPatch as ClientSettingsPatch,
  };
}

// ── Hooks ────────────────────────────────────────────────────────────

/**
 * Non-hook accessor for the current merged client settings snapshot.
 * Used by non-React code paths (e.g. runtime services) that need the latest
 * settings without subscribing.
 */
export function getClientSettings(): ClientSettings {
  return getClientSettingsSnapshot();
}

export function useClientSettingsHydrated(): boolean {
  return useSyncExternalStore(
    subscribeClientSettingsHydration,
    getClientSettingsHydratedSnapshot,
    () => false,
  );
}

const selectWholeClientSettings = (settings: ClientSettings) => settings;

/**
 * The selection, not the whole snapshot, is what the store compares, so a write re-renders only
 * readers whose selected value changed. Selectors may build objects or arrays: a structurally
 * equal result keeps the previous reference.
 */
export function useClientSettings<T = ClientSettings>(
  selector?: (settings: ClientSettings) => T,
): T {
  const select = selector ?? (selectWholeClientSettings as (settings: ClientSettings) => T);
  const committed = useRef<{ readonly value: T } | null>(null);
  const [getSelection, getServerSelection] = useMemo(() => {
    let memo: { readonly snapshot: ClientSettings; readonly value: T } | null = null;
    const selectFrom = (snapshot: ClientSettings): T => {
      if (memo?.snapshot === snapshot) return memo.value;
      const next = select(snapshot);
      const previous = memo?.value ?? committed.current?.value;
      const value = previous !== undefined && Equal.equals(previous, next) ? (previous as T) : next;
      memo = { snapshot, value };
      return value;
    };
    return [
      () => selectFrom(getClientSettingsSnapshot()),
      () => selectFrom(DEFAULT_CLIENT_SETTINGS),
    ] as const;
  }, [select]);
  const value = useSyncExternalStore(subscribeClientSettings, getSelection, getServerSelection);
  useEffect(() => {
    committed.current = { value };
  }, [value]);
  return value;
}

function mergeEnvironmentSettings(
  serverSettings: ServerSettings,
  clientSettings: ClientSettings,
): UnifiedSettings {
  return { ...serverSettings, ...clientSettings };
}

/** Selecting inside the client store keeps a client write from re-rendering unaffected readers. */
function useMergedSettings<T>(
  serverSettings: ServerSettings,
  selector: ((settings: UnifiedSettings) => T) | undefined,
): T {
  return useClientSettings((clientSettings) => {
    const merged = mergeEnvironmentSettings(serverSettings, clientSettings);
    return selector ? selector(merged) : (merged as T);
  });
}

/** Read current settings for one environment, merged with client-local preferences. */
export function useEnvironmentSettings<T = UnifiedSettings>(
  environmentId: EnvironmentId,
  selector?: (settings: UnifiedSettings) => T,
): T {
  const serverSettings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  return useMergedSettings(serverSettings ?? DEFAULT_SERVER_SETTINGS, selector);
}

/** Primary-only settings access for the settings UI and other explicitly global surfaces. */
export function usePrimarySettings<T = UnifiedSettings>(
  selector?: (settings: UnifiedSettings) => T,
): T {
  return useMergedSettings(useAtomValue(primaryServerSettingsAtom), selector);
}

/**
 * Returns an updater that routes each key to the correct backing store.
 *
 * Server keys are sent to the server and show once its settings come back.
 * Client keys go through client persistence.
 */
function useUpdateSettingsTarget(environmentId: EnvironmentId | null) {
  const persistServerSettings = useAtomCommand(
    serverEnvironment.updateSettings,
    "server settings update",
  );
  const updateSettings = useCallback(
    (patch: UnifiedSettingsPatch) => {
      const { serverPatch, clientPatch } = splitPatch(patch);

      if (Object.keys(serverPatch).length > 0) {
        if (environmentId) {
          void persistServerSettings({
            environmentId,
            input: { patch: serverPatch },
          });
        }
      }
      if (Object.keys(clientPatch).length > 0) {
        persistClientSettings({
          ...getClientSettingsSnapshot(),
          ...clientPatch,
        });
      }
    },
    [environmentId, persistServerSettings],
  );

  return updateSettings;
}

export function useSettingsForTarget(
  target: { readonly environmentId: EnvironmentId; readonly settings: ServerSettings } | null,
) {
  const settings = useMergedSettings<UnifiedSettings>(
    target?.settings ?? DEFAULT_SERVER_SETTINGS,
    undefined,
  );
  const updateSettings = useUpdateSettingsTarget(target?.environmentId ?? null);
  return { settings, updateSettings };
}

export function useUpdateEnvironmentSettings(environmentId: EnvironmentId) {
  return useUpdateSettingsTarget(environmentId);
}

export function useUpdatePrimarySettings() {
  return useUpdateSettingsTarget(usePrimaryEnvironment()?.environmentId ?? null);
}

export function useUpdateClientSettings() {
  return useCallback((patch: ClientSettingsPatch) => {
    persistClientSettings({
      ...getClientSettingsSnapshot(),
      ...patch,
    });
  }, []);
}

function __setClientSettingsForTests(settings: ClientSettings): void {
  clientSettingsHydrationGeneration += 1;
  clientSettingsSnapshot = settings;
  clientSettingsHydrated = true;
  clientSettingsHydrationPromise = null;
}

type SettingsEdit = Extract<
  MateActionInput<"updateSettings">,
  { readonly providerInstance: unknown } | { readonly projectScript: unknown }
>;

export type AgentEdit = Extract<
  SettingsEdit,
  { readonly providerInstance: unknown }
>["providerInstance"];
export type ActionEdit = Extract<
  SettingsEdit,
  { readonly projectScript: unknown }
>["projectScript"]["edit"];

const UPDATE_FIRST = "This Mate has to update first. Try again once it has.";

const useTakesEdits = (environmentId: EnvironmentId) =>
  useEnvironment(environmentId)?.serverConfig?.environment?.capabilities?.settingsEdits === true;

/**
 * Sends one coding agent's or one action's edit, which the Mate applies to the settings it holds.
 * The caller shows a failure.
 */
export function useSettingsEdit(environmentId: EnvironmentId) {
  const takesEdits = useTakesEdits(environmentId);
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    reportFailure: false,
    reportDefect: false,
  });
  return useCallback(
    async (input: SettingsEdit) =>
      takesEdits
        ? updateSettings({ environmentId, input })
        : AsyncResult.failure(Cause.fail(new Error(UPDATE_FIRST))),
    [environmentId, takesEdits, updateSettings],
  );
}

/** An edit's end, told apart from an answer that never came: the edit may stand or not. */
export type SettingsEditAnswer =
  | { readonly kind: "saved"; readonly settings: ServerSettings }
  | { readonly kind: "refused"; readonly reason: string }
  | { readonly kind: "unanswered" };

const heldUpdateSettings = mateCommand(serverEnvironment.updateSettings);

/**
 * Edits that hold their Mate connected until it answers, whatever is on screen by then, and the
 * settings read again after an answer was lost: a patch that changes nothing, which the Mate
 * answers with its settings after any write it still has in hand. The read waits for the link and
 * an edit does not: one sent once the Mate is back could meet settings its person never saw.
 */
export function useHeldSettings(environmentId: EnvironmentId) {
  const takesEdits = useTakesEdits(environmentId);
  const environments = useAccountEnvironments();
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    reportFailure: false,
    reportDefect: false,
  });
  const updateOnceConnected = useMateCommand(heldUpdateSettings, {
    reportFailure: false,
    reportDefect: false,
  });
  return useMemo(
    () => ({
      edit: async (input: SettingsEdit): Promise<SettingsEditAnswer> => {
        if (!takesEdits) return { kind: "refused", reason: UPDATE_FIRST };
        const release = environments?.hold(environmentId);
        const result = await updateSettings({ environmentId, input });
        release?.();
        if (result._tag === "Success") return { kind: "saved", settings: result.value };
        const reason = isAtomCommandInterrupted(result)
          ? null
          : pressFailureWords(squashAtomCommandFailure(result));
        return reason === null ? { kind: "unanswered" } : { kind: "refused", reason };
      },
      read: async (): Promise<ServerSettings | null> => {
        const result = await updateOnceConnected({ environmentId, input: { patch: {} } });
        return result._tag === "Success" ? result.value : null;
      },
    }),
    [environmentId, environments, takesEdits, updateOnceConnected, updateSettings],
  );
}
