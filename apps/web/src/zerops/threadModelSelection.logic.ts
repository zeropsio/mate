import type { ModelCapabilities, ModelSelection, ProviderInstanceId } from "@t3tools/contracts";
import {
  buildExplicitProviderOptionSelectionsFromDescriptors,
  getProviderOptionDescriptors,
} from "@t3tools/shared/model";

/**
 * A thread has one model selection, held on the server. A tab's draft only
 * carries a pick until the thread takes it: the composer shows and sends the
 * thread's selection, never a per-tab copy.
 */

/** A selection by value: option order and absent against empty options don't count. */
export function modelSelectionKey(selection: ModelSelection | null | undefined): string | null {
  if (!selection) return null;
  const options = (selection.options ?? [])
    .map((option) => [option.id, option.value] as const)
    .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify([selection.instanceId, selection.model, options]);
}

interface DraftModelSelection {
  readonly modelSelectionByProvider?:
    | Partial<Record<ProviderInstanceId, ModelSelection>>
    | undefined;
  readonly activeProvider?: ProviderInstanceId | null | undefined;
}

/** The pick a draft holds for the instance it shows, if any. */
function draftModelSelection(
  draft: DraftModelSelection | null | undefined,
  threadSelection: ModelSelection,
): ModelSelection | null {
  const instanceId = draft?.activeProvider ?? threadSelection.instanceId;
  return draft?.modelSelectionByProvider?.[instanceId] ?? null;
}

export function selectionToWrite(input: {
  readonly threadChanged: boolean;
  readonly draft: DraftModelSelection | null | undefined;
  readonly threadSelection: ModelSelection;
  readonly capabilitiesFor?: ((selection: ModelSelection) => ModelCapabilities | null) | undefined;
}): ModelSelection | "clear" | null {
  if (input.threadChanged) return null;
  const drafted = draftModelSelection(input.draft, input.threadSelection);
  if (drafted === null) return null;
  const pick = withThreadOptions(drafted, input.threadSelection, input.capabilitiesFor);
  return modelSelectionKey(pick) === modelSelectionKey(input.threadSelection) ? "clear" : pick;
}

/**
 * A pick without options of the thread's own model keeps the thread's options.
 * Another model starts on its own defaults: traits picked apply only to the
 * model they were picked on.
 */
function withThreadOptions(
  pick: ModelSelection,
  threadSelection: ModelSelection,
  capabilitiesFor: ((selection: ModelSelection) => ModelCapabilities | null) | undefined,
): ModelSelection {
  if (
    pick.options !== undefined ||
    pick.instanceId !== threadSelection.instanceId ||
    pick.model !== threadSelection.model
  )
    return pick;
  const caps = capabilitiesFor?.(pick);
  const kept = caps
    ? buildExplicitProviderOptionSelectionsFromDescriptors(
        getProviderOptionDescriptors({ caps, selections: threadSelection.options }),
        threadSelection.options,
      )
    : undefined;
  return kept ? { ...pick, options: kept } : pick;
}

/** A draft's model picks by value, whatever thread they are for. */
export function draftPicksKey(draft: DraftModelSelection | null | undefined): string {
  const picks = Object.entries(draft?.modelSelectionByProvider ?? {})
    .map(([instanceId, selection]) => [instanceId, modelSelectionKey(selection)] as const)
    .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify([draft?.activeProvider ?? null, picks]);
}

/** What this tab last saw of its thread's selection. */
export interface SeenThread {
  readonly refKey: string | null;
  /** The thread's selection; null until the thread is open here. */
  readonly threadKey: string | null;
  readonly written: readonly { readonly key: string }[];
  /** The draft's picks when this thread opened, before it loaded. */
  readonly picksAtOpen: string | null;
}

/**
 * What the thread's selection as read now is to this tab: `foreign` when it changed elsewhere and
 * wins over the tab's pick. The echo of this tab's own pick is no change from elsewhere, and
 * neither is the thread arriving after the person picked while it loaded: such a pick stays and
 * goes to the thread. The list of conversations tells a thread's selection before the thread
 * opens, and a thread not open yet refuses a pick, so until then it counts as loading.
 */
export function seeThread(
  previous: SeenThread,
  now: {
    readonly refKey: string | null;
    readonly threadKey: string | null;
    readonly open: boolean;
    readonly picks: string;
  },
): SeenThread & { readonly foreign: boolean } {
  const sameRef = previous.refKey === now.refKey;
  const openedBefore = sameRef && previous.threadKey !== null;
  const threadKey = now.open || openedBefore ? now.threadKey : null;
  const picksAtOpen = sameRef ? previous.picksAtOpen : now.picks;
  const moved = !sameRef || previous.threadKey !== threadKey;
  const confirmed =
    moved && sameRef ? previous.written.findIndex((pick) => pick.key === threadKey) : -1;
  const loadedAfterPick =
    moved && sameRef && previous.threadKey === null && now.picks !== picksAtOpen;
  const foreign = moved && confirmed === -1 && !loadedAfterPick;
  return {
    refKey: now.refKey,
    threadKey,
    written: foreign ? [] : previous.written.slice(confirmed + 1),
    picksAtOpen,
    foreign,
  };
}
