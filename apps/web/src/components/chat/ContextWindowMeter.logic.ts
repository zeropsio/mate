import type { ModelSelection, ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts";
import { nearCompactionPoint } from "@t3tools/shared/contextCompaction";
import {
  resolveSelectableProviderInstanceEntry,
  type ProviderInstanceEntry,
} from "../../providerInstances";
import type { SessionPhase } from "../../types";
import { getTriggerDisplayModelName, type ModelEsque } from "./providerIconUtils";

/** Claude's prompt cache lasts an hour; past it, the next message reads the whole context again. */
const COLD_CACHE_MINUTES = 70;

export function providerSupportsManualCompaction(
  provider: ProviderInstanceEntry | null | undefined,
): boolean {
  return provider?.snapshot.slashCommands.some((command) => command.name === "compact") ?? false;
}

export function hasAvailableCompactionProvider(input: {
  readonly providers: ReadonlyArray<ProviderInstanceEntry>;
  readonly driverKind: ProviderDriverKind;
  readonly instanceId: ProviderInstanceId | null;
  readonly lockedInstanceId: ProviderInstanceId | null;
}): boolean {
  const driverProviders = input.providers.filter(
    (provider) => provider.driverKind === input.driverKind,
  );
  const lockedContinuationGroupKey = input.lockedInstanceId
    ? driverProviders.find((provider) => provider.instanceId === input.lockedInstanceId)
        ?.continuationGroupKey
    : undefined;
  const compatibleProviders = lockedContinuationGroupKey
    ? driverProviders.filter(
        (provider) => provider.continuationGroupKey === lockedContinuationGroupKey,
      )
    : driverProviders;

  return providerSupportsManualCompaction(
    resolveSelectableProviderInstanceEntry(compatibleProviders, input.instanceId ?? undefined),
  );
}

export interface ResumeCompactionInput {
  readonly mateName: string;
  readonly threadId: string | undefined;
  readonly usage: {
    readonly usedTokens: number;
    readonly autoCompactThreshold?: number | null;
    readonly updatedAt: string;
  } | null;
  /** The driver the conversation runs on; null before it has started. */
  readonly provider: string | null;
  readonly now: string;
  readonly detailLoading: boolean;
  readonly readAlong: boolean;
  readonly pendingUserInputs: number;
  readonly phase: SessionPhase;
  readonly sending: boolean;
}

/**
 * The offer to summarise: a Claude conversation near its compaction point whose prompt cache has
 * expired, so the next message reads every token again at full price. Opening Context clears this
 * snapshot's dot; Summarise stays at the top of Context while the offer stands.
 */
export function resumeCompactionHint(input: ResumeCompactionInput, seen: ReadonlySet<string>) {
  if (
    input.threadId === undefined ||
    input.usage === null ||
    input.provider !== "claudeAgent" ||
    !nearCompactionPoint(input.usage) ||
    input.detailLoading ||
    input.readAlong ||
    input.pendingUserInputs > 0 ||
    // Hide it from the send itself, including the gap before the turn starts.
    input.sending ||
    input.phase === "running"
  ) {
    return null;
  }

  const age = Date.parse(input.now) - Date.parse(input.usage.updatedAt);
  if (!Number.isFinite(age) || age < COLD_CACHE_MINUTES * 60_000) return null;
  const key = `${input.threadId}:${input.usage.updatedAt}`;
  return {
    mateName: input.mateName,
    usedTokens: input.usage.usedTokens,
    showDot: !seen.has(key),
    opened: (keys: ReadonlySet<string>) => (keys.has(key) ? keys : new Set(keys).add(key)),
  };
}

export function resolveContextWindowModelDisplayName(
  selection: ModelSelection | null | undefined,
  modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>,
): string | null {
  if (!selection) {
    return null;
  }

  const selectedModel = modelOptionsByInstance
    .get(selection.instanceId)
    ?.find((model) => model.slug === selection.model);

  return selectedModel ? getTriggerDisplayModelName(selectedModel) : selection.model;
}

export function formatContextWindowCompactionMessage(
  modelDisplayName: string | null | undefined,
  autoCompactThreshold?: number | null,
): string {
  if (typeof autoCompactThreshold === "number" && autoCompactThreshold > 0) {
    return `Compacts automatically at ${autoCompactThreshold.toLocaleString("en-US")} tokens.`;
  }
  return modelDisplayName
    ? `Context for ${modelDisplayName} compacts automatically when needed.`
    : "Context compacts automatically when needed.";
}

/**
 * Whether the footer should hold the meter's slot before a snapshot exists.
 *
 * The snapshot comes from thread activities, which load after the shell.
 * Reserving the slot while the detail loads, for a started thread, keeps the
 * attach button still until the meter mounts. Once the detail is in, a
 * missing snapshot means there is no usage to show and nothing is reserved.
 *
 * The meter renders from stored activities whatever the provider's state, so
 * only a provider known not to stream usage skips the reservation. An unknown
 * provider (catalog still loading, or the thread's provider disabled) reserves.
 */
export function shouldReserveContextWindowMeter(input: {
  readonly meterEnabled: boolean;
  readonly detailLoading: boolean;
  readonly threadStarted: boolean;
  /** `null` while the thread's provider is not in the catalog. */
  readonly providerReportsContextWindow: boolean | null;
}): boolean {
  return (
    input.meterEnabled &&
    input.detailLoading &&
    input.threadStarted &&
    input.providerReportsContextWindow !== false
  );
}
