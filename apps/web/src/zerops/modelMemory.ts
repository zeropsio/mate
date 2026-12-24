/**
 * The models each Mate last offered this browser, and the model each conversation last ran, kept
 * under the person's account: a page draws the picker from them and takes a pick while the Mate's
 * own answer is on its way, and that answer replaces them. They say nothing of an agent's sign-in,
 * limits or commands, and Send waits for the answer. They are forgotten at sign-out with the rest
 * of what a load remembers (`mateIdentityMemory.ts`).
 */
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import {
  ForwardCompatibleRecord,
  ModelSelection,
  ServerProvider,
  type EnvironmentId,
  type ServerConfig,
} from "@t3tools/contracts";
import type { UnifiedSettings } from "@t3tools/contracts/settings";
import * as Schema from "effect/Schema";
import { useEffect, useMemo } from "react";

import { storedValue } from "../lib/storedState";
import { applyProviderInstanceSettings, deriveProviderInstanceEntries } from "../providerInstances";

const MATES_KEPT = 12;
const CONVERSATIONS_KEPT = 60;

const mates = storedValue(
  "mate:agent-models:v1",
  ForwardCompatibleRecord(Schema.Array(ServerProvider)),
  {},
);
const conversations = storedValue(
  "mate:thread-models:v1",
  ForwardCompatibleRecord(ModelSelection),
  {},
);

/** `held` with `value` as its newest entry, the oldest beyond `kept` dropped. */
function withNewest<Value>(
  held: Readonly<Record<string, Value>>,
  key: string,
  value: Value,
  kept: number,
): Readonly<Record<string, Value>> {
  const { [key]: _replaced, ...others } = held;
  return Object.fromEntries([...Object.entries(others).slice(1 - kept), [key, value]]);
}

/** The agents that can run now, by their models alone. */
export function agentsToRemember(
  providers: ReadonlyArray<ServerProvider>,
  settings: Pick<UnifiedSettings, "providerInstances">,
): ReadonlyArray<ServerProvider> {
  return applyProviderInstanceSettings(deriveProviderInstanceEntries(providers), settings)
    .filter(
      (entry) =>
        entry.enabled &&
        entry.installed &&
        entry.isAvailable &&
        entry.status !== "error" &&
        entry.snapshot.auth.status !== "unauthenticated" &&
        entry.models.length > 0,
    )
    .map(({ snapshot }) => ({
      instanceId: snapshot.instanceId,
      driver: snapshot.driver,
      displayName: snapshot.displayName,
      accentColor: snapshot.accentColor,
      badgeLabel: snapshot.badgeLabel,
      continuation: snapshot.continuation,
      showInteractionModeToggle: snapshot.showInteractionModeToggle,
      reportsContextWindow: snapshot.reportsContextWindow,
      requiresNewThreadForModelChange: snapshot.requiresNewThreadForModelChange,
      enabled: true,
      installed: true,
      version: null,
      status: "ready",
      auth: { status: "unknown" },
      checkedAt: "1970-01-01T00:00:00.000Z",
      // The person's own models are kept as the agent's: the settings that add them aren't read yet.
      models: snapshot.models.map((model) => ({ ...model, isCustom: false })),
      slashCommands: [],
      skills: [],
    }));
}

export function rememberAgents(environmentId: string, agents: ReadonlyArray<ServerProvider>): void {
  const held = mates.read();
  // Compared as they are stored: a field nothing says is no field there.
  if (sameValue(held[environmentId], JSON.parse(JSON.stringify(agents)))) return;
  mates.write(withNewest(held, environmentId, agents, MATES_KEPT));
}

export const rememberedAgents = (environmentId: string): ReadonlyArray<ServerProvider> =>
  mates.read()[environmentId] ?? [];

/** `key`: the conversation as `${environmentId}/${threadId}`. */
export function rememberConversationModel(key: string, selection: ModelSelection): void {
  if (selection.model === "") return;
  const held = conversations.read();
  if (sameValue(held[key], selection)) return;
  conversations.write(withNewest(held, key, selection, CONVERSATIONS_KEPT));
}

export const rememberedConversationModel = (key: string): ModelSelection | undefined =>
  conversations.read()[key];

/**
 * The agents and settings the composer picks a model from: the Mate's own once `config` is read,
 * until then those remembered of it, each enabled as it was.
 */
export function useOfferedAgents(
  environmentId: EnvironmentId | null,
  config: ServerConfig | null,
  settings: UnifiedSettings,
): { readonly providers: ReadonlyArray<ServerProvider>; readonly settings: UnifiedSettings } {
  const read = config?.providers;
  const readSettings = config?.settings;
  useEffect(() => {
    if (environmentId === null || read === undefined || readSettings === undefined) return;
    const agents = agentsToRemember(read, readSettings);
    // An agent list still being read offers nothing to remember.
    if (agents.length > 0) rememberAgents(environmentId, agents);
  }, [environmentId, read, readSettings]);
  const unread = read === undefined;
  const remembered = useMemo(
    () => (unread && environmentId !== null ? rememberedAgents(environmentId) : NO_AGENTS),
    [environmentId, unread],
  );
  return useMemo(() => {
    if (read !== undefined) return { providers: read, settings };
    if (remembered.length === 0) return { providers: NO_AGENTS, settings };
    return {
      providers: remembered,
      settings: {
        ...settings,
        providerInstances: Object.fromEntries(
          remembered.map((agent) => [agent.instanceId, { driver: agent.driver, enabled: true }]),
        ),
      },
    };
  }, [read, remembered, settings]);
}

const NO_AGENTS: ReadonlyArray<ServerProvider> = [];

/** Remembers the model `threadId` runs, as its Mate says it. */
export function useRememberConversationModel(
  environmentId: string,
  threadId: string | undefined,
  selection: ModelSelection | undefined,
): void {
  useEffect(() => {
    if (threadId !== undefined && selection !== undefined)
      rememberConversationModel(`${environmentId}/${threadId}`, selection);
  }, [environmentId, selection, threadId]);
}
