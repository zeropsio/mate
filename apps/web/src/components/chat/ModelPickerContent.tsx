import {
  ANTIGRAVITY_DEFAULT_MODEL,
  type ProviderInstanceId,
  type ProviderDriverKind,
  type ResolvedKeybindingsConfig,
} from "@t3tools/contracts";
import { MOTION } from "@t3tools/shared/brand";
import { resolveSelectableModel } from "@t3tools/shared/model";
import { useAtomValue } from "@effect/atom-react";
import { LegendList, type LegendListRef } from "@legendapp/list/react";
import {
  memo,
  useMemo,
  useState,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import { ChevronRightIcon, SearchIcon } from "lucide-react";
import { ModelListRow } from "./ModelListRow";
import type { ModelPickerAgentPanels } from "./ModelListPanel";
import { ModelPickerAccountList, ModelPickerAddAccount } from "./ModelPickerAccounts";
import {
  accountRows,
  addWays,
  pickerAgents,
  usePickerAccounts,
  type PickerAgent,
} from "./ModelPickerAccounts.logic";
import { ModelPickerAgentHead, ModelPickerOtherAgents } from "./ModelPickerAgents";
import { agentPlanLeft, modelLimitLeft, useAgentLimitClock } from "./agentUsageLimit";
import {
  modelPickerLegacySectionKey,
  modelPickerModelKey,
  parseModelPickerLegacySectionKey,
  parseModelPickerModelKey,
} from "./modelPickerKeys";
import { buildModelPickerSearchText, scoreModelPickerSearch } from "./modelPickerSearch";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxListVirtualized,
} from "../ui/combobox";
import { ModelEsque } from "./providerIconUtils";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { MODEL_PICKER_CONTENT_ID } from "../../modelPickerVisibility";
import { primaryServerKeybindingsAtom } from "../../state/server";
import {
  modelPickerJumpCommandForIndex,
  modelPickerJumpIndexFromCommand,
  resolveShortcutCommand,
  shortcutLabelForCommand,
} from "../../keybindings";
import { useClientSettings, useUpdateClientSettings } from "~/hooks/useSettings";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { getVirtualizedScrollFadeClassName } from "../ui/scroll-area";
import { Text } from "../ui/text";
import { TooltipProvider } from "../ui/tooltip";
import {
  isProviderInstancePickerReady,
  isProviderInstancePickerVisible,
  type ProviderInstanceEntry,
} from "../../providerInstances";
import { providerModelKey, sortProviderModelItems } from "../../modelOrdering";
import { hasRuntimeModelCatalog } from "../../providerModels";
import { agentModels } from "./modelListState";

type ModelPickerItem = {
  slug: string;
  name: string;
  shortName?: string;
  description?: string;
  subProvider?: string;
  badge?: "new";
  instanceId: ProviderInstanceId;
  driverKind: ProviderDriverKind;
  instanceDisplayName: string;
  continuationGroupKey?: string | undefined;
  isLegacy?: boolean | undefined;
  isUnavailable?: boolean | undefined;
  textOnly?: boolean | undefined;
};

export function resolveModelPickerSelectedModel(input: {
  driverKind: ProviderDriverKind | undefined;
  model: string;
  options: ReadonlyArray<ModelEsque>;
}) {
  if (input.driverKind === "antigravity" && input.model === ANTIGRAVITY_DEFAULT_MODEL) {
    const availableModels = input.options.filter(
      (option) => option.slug !== ANTIGRAVITY_DEFAULT_MODEL && !option.isUnavailable,
    );
    return (
      availableModels.find((option) => option.aliases?.includes(ANTIGRAVITY_DEFAULT_MODEL)) ??
      availableModels.find((option) => option.isDefault)
    );
  }
  return input.options.find((option) => option.slug === input.model);
}

function shouldIncludeModelPickerOption(input: {
  readonly entry: ProviderInstanceEntry;
  readonly option: ModelEsque;
  readonly activeInstanceId: ProviderInstanceId;
  readonly activeModel: string;
}): boolean {
  if (input.entry.driverKind === "antigravity" && input.option.slug === ANTIGRAVITY_DEFAULT_MODEL) {
    return false;
  }
  if (isProviderInstancePickerReady(input.entry)) return true;
  return (
    input.entry.enabled &&
    hasRuntimeModelCatalog(input.entry.driverKind) &&
    input.entry.instanceId === input.activeInstanceId &&
    input.option.slug === input.activeModel &&
    input.option.isUnavailable === true
  );
}

/**
 * Why an agent the picker lists cannot run, as its Mate said it (too old, a sign-in it could not
 * verify, a check that failed): `null` for one that can, or that is not signed in, which its own
 * panel says.
 */
function cannotRunReason(entry: {
  readonly snapshot: Parameters<typeof agentModels>[0];
  readonly displayName: string;
}): string | null {
  if (agentModels(entry.snapshot) !== "unusable") return null;
  return entry.snapshot.message?.trim() || `${entry.displayName} can't run right now.`;
}

/** Where the menu stands: an agent's accounts and models, its older ones, or Add an account. */
type PickerStep = "models" | "older" | "add";

/** A no-op `requestClose` for callers that only need to know whether a panel exists, never render it. */
function noopRequestClose(): void {}

/**
 * Whether `entry`'s models should be excluded from the picker's
 * cross-instance listings (favorites, search) because it renders a panel
 * instead of models. After the zerops overlay, an agent signed in by
 * someone else (or unrecorded) can still read `status: "ready"` —
 * `shouldIncludeModelPickerOption` alone would not catch it, so picking one
 * of its models from favorites or search would silently do nothing.
 */
function isModelPickerEntryPaneled(
  entry: ProviderInstanceEntry,
  agentPanels: ModelPickerAgentPanels | undefined,
): boolean {
  return agentPanels?.render(entry, noopRequestClose) != null;
}

function adjacentModelPickerProvider(input: {
  entries: ReadonlyArray<ProviderInstanceEntry>;
  selectedInstanceId: ProviderInstanceId;
  direction: 1 | -1;
  selectableUnavailableInstanceIds: ReadonlySet<ProviderInstanceId> | undefined;
}) {
  const providers = input.entries
    .filter(
      (entry) =>
        isProviderInstancePickerReady(entry) ||
        input.selectableUnavailableInstanceIds?.has(entry.instanceId),
    )
    .map((entry) => entry.instanceId);
  const index = providers.indexOf(input.selectedInstanceId);
  if (providers.length === 0) return input.selectedInstanceId;
  return providers[
    index < 0
      ? input.direction === 1
        ? 0
        : providers.length - 1
      : (index + input.direction + providers.length) % providers.length
  ]!;
}

const EMPTY_MODEL_JUMP_LABELS = new Map<string, string>();
const MODEL_LIST_ESTIMATED_ITEM_SIZE = 32;

/** Up to this many models the list stands without its search field. */
const LISTED_AT_A_GLANCE = 8;

export const ModelPickerContent = memo(function ModelPickerContent(props: {
  /** The instance currently selected in the composer (combobox "value"). */
  activeInstanceId: ProviderInstanceId;
  model: string;
  /**
   * The instance a started conversation runs on now; null before it started. Every other
   * instance stays selectable and says it continues the conversation.
   */
  runsOn: ProviderInstanceId | null;
  /**
   * All configured provider instances in display order: the agents the picker lists, a line
   * each, and where their display names are read.
   */
  instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  keybindings?: ResolvedKeybindingsConfig;
  /**
   * Model options per instance. Keyed by `ProviderInstanceId` so the
   * default Codex instance and any custom Codex instances each have their
   * own list (custom instances typically start with the same built-in
   * model set but are free to diverge via customModels).
   */
  modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  terminalOpen: boolean;
  onRequestClose?: () => void;
  getModelDisabledReason?: (instanceId: ProviderInstanceId, model: string) => string | null;
  /**
   * Zerops sign-in gating: a non-null result makes `entry`'s row
   * selectable even while it is not `isProviderInstancePickerReady` (the
   * agent behind it is not runnable by this viewer right now), and swaps
   * the whole list area for the returned panel instead of that instance's
   * models. `undefined`/`null` for every entry is exactly today's behavior.
   */
  agentPanels?: ModelPickerAgentPanels;
  /**
   * What stands under the models (the composer's effort, the model's other choices, the access):
   * the picked model's, so it stands only under the models of the agent the conversation runs on,
   * never under another's, where it would read as that agent's choices.
   */
  beside?: ReactNode;
  /**
   * Opened for the effort or the access (their shortcuts): the keyboard stands on that control at
   * once, the arrows moving the scale or Enter opening the access.
   */
  startOn?: "models" | "effort" | "access";
  /** `keepsChoices`: another account of the same agent on the same model, its effort kept. */
  onInstanceModelChange: (
    instanceId: ProviderInstanceId,
    model: string,
    keepsChoices?: boolean,
  ) => void;
}) {
  const {
    keybindings: providedKeybindings,
    modelOptionsByInstance,
    instanceEntries,
    getModelDisabledReason,
    onInstanceModelChange,
  } = props;
  const [searchQuery, setSearchQuery] = useState("");
  const [showTopScrollFade, setShowTopScrollFade] = useState(false);
  const [showBottomScrollFade, setShowBottomScrollFade] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const modelListRef = useRef<LegendListRef | null>(null);
  const pickerContentRef = useRef<HTMLDivElement>(null);
  const highlightedModelKeyRef = useRef<string | null>(null);
  const startsOn = useRef(props.startOn ?? "models");
  const favorites = useClientSettings((s) => s.favorites ?? []);
  const activeEntry = props.instanceEntries.find(
    (entry) => entry.instanceId === props.activeInstanceId,
  );
  const activeModel = resolveModelPickerSelectedModel({
    driverKind: activeEntry?.driverKind,
    model: props.model,
    options: modelOptionsByInstance.get(props.activeInstanceId) ?? [],
  });
  const activeModelSlug =
    activeModel?.slug ?? (props.model === ANTIGRAVITY_DEFAULT_MODEL ? "" : props.model);
  const activeModelKey = activeModelSlug
    ? modelPickerModelKey(props.activeInstanceId, activeModelSlug)
    : null;
  const activeInstanceHasSelectableUnavailableModel =
    activeEntry !== undefined &&
    (modelOptionsByInstance.get(props.activeInstanceId) ?? []).some((option) =>
      shouldIncludeModelPickerOption({
        entry: activeEntry,
        option,
        activeInstanceId: props.activeInstanceId,
        activeModel: activeModelSlug,
      }),
    ) &&
    !isProviderInstancePickerReady(activeEntry);
  // It opens on the agent the conversation runs on. Another agent's models, an agent's older ones
  // and the agents to sign in are each a step in, with a way back; nothing unfolds in place.
  const [selectedInstanceId, setSelectedInstanceId] = useState(props.activeInstanceId);
  const [step, setStep] = useState<PickerStep>("models");
  const atHome = selectedInstanceId === props.activeInstanceId;
  const frameRef = useRef<HTMLDivElement>(null);
  /** The menu as the last press left it: the step it opened eases in from here. */
  const leaving = useRef<{ readonly height: number; readonly deeper: boolean } | null>(null);
  /** As tall as it opened: a step's longer list scrolls within that. */
  const [homeHeight, setHomeHeight] = useState(0);
  const serverKeybindings = useAtomValue(primaryServerKeybindingsAtom);
  const keybindings = providedKeybindings ?? serverKeybindings;
  const updateSettings = useUpdateClientSettings();

  const focusSearchInput = useCallback(() => {
    if (startsOn.current !== "models") {
      const control = pickerContentRef.current?.parentElement?.querySelector<HTMLElement>(
        startsOn.current === "effort"
          ? "[data-effort-scale] input"
          : '[data-composer-model-choices] [aria-label="Access"]',
      );
      if (control) return control.focus({ preventScroll: true });
    }
    // Under a finger the search takes the caret only when it is tapped: focused for the person, it
    // raised the phone's keyboard over the list they opened the menu to pick from.
    if (window.matchMedia("(pointer: coarse)").matches) return;
    // A step with no list to search (the agents to sign in, an agent's panel) starts at its first
    // press after the way back.
    const start =
      searchInputRef.current ??
      [...(pickerContentRef.current?.querySelectorAll<HTMLElement>("button") ?? [])].find(
        (button) => button.closest("[data-model-picker-head]") === null,
      );
    start?.focus({ preventScroll: true });
  }, []);

  const goTo = useCallback(
    (instanceId: ProviderInstanceId, next: PickerStep, deeper: boolean) => {
      startsOn.current = "models";
      const height = frameRef.current?.offsetHeight ?? 0;
      leaving.current = { height, deeper };
      setHomeHeight((home) => Math.max(home, height));
      setSearchQuery("");
      setSelectedInstanceId(instanceId);
      setStep(next);
      window.requestAnimationFrame(() => {
        focusSearchInput();
      });
    },
    [focusSearchInput],
  );
  const goBack =
    step !== "models"
      ? () => goTo(selectedInstanceId, "models", false)
      : atHome
        ? null
        : () => goTo(props.activeInstanceId, "models", false);

  // A step takes the height of what it lists: the menu stands on its control, so only its top
  // edge moves, and what it lists comes in from the side the press went to.
  useLayoutEffect(() => {
    const from = leaving.current;
    const frame = frameRef.current;
    leaving.current = null;
    if (from === null || frame === null || prefersReducedMotion()) return;
    const timing = { duration: MOTION.duration.base, easing: MOTION.easing.out };
    const slides = [
      frame.animate(
        [{ height: `${from.height}px` }, { height: `${frame.offsetHeight}px` }],
        timing,
      ),
      pickerContentRef.current?.animate(
        [
          { opacity: 0, transform: `translateX(${from.deeper ? 12 : -12}px)` },
          { opacity: 1, transform: "none" },
        ],
        timing,
      ),
    ];
    return () => {
      for (const slide of slides) slide?.cancel();
    };
  }, [selectedInstanceId, step]);

  useLayoutEffect(() => {
    focusSearchInput();
    const frame = window.requestAnimationFrame(() => {
      focusSearchInput();
    });
    const timeout = window.setTimeout(() => {
      focusSearchInput();
    }, 0);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [focusSearchInput]);

  // Create a Set for efficient lookup. Favorites are keyed by
  // `${instanceId}:${slug}`; the storage schema widened from ProviderDriverKind
  // to ProviderInstanceId so pre-migration favorites keyed by driver slugs
  // (e.g. `"codex:gpt-5"`) still resolve — the default instance id equals
  // the driver slug.
  const favoritesSet = useMemo(() => {
    return new Set(favorites.map((fav) => providerModelKey(fav.provider, fav.model)));
  }, [favorites]);

  /**
   * Lookup table keyed by `instanceId`. Used for display name + driver
   * kind enrichment and for `ready`/enabled filtering before flattening
   * models into the search list.
   */
  const entryByInstanceId = useMemo(
    () => new Map(instanceEntries.map((entry) => [entry.instanceId, entry])),
    [instanceEntries],
  );
  const selectableUnavailableInstanceIds = useMemo(() => {
    const instanceIds = new Set<ProviderInstanceId>();
    if (activeInstanceHasSelectableUnavailableModel) {
      instanceIds.add(props.activeInstanceId);
    }
    if (props.agentPanels) {
      for (const entry of instanceEntries) {
        if (props.agentPanels.render(entry, noopRequestClose) != null) {
          instanceIds.add(entry.instanceId);
        }
      }
    }
    return instanceIds.size > 0 ? instanceIds : undefined;
  }, [
    activeInstanceHasSelectableUnavailableModel,
    instanceEntries,
    modelOptionsByInstance,
    props.activeInstanceId,
    props.agentPanels,
  ]);

  // Narrower than `selectableUnavailableInstanceIds`: an instance with an actual zerops panel is
  // named among the agents, never called unavailable — its panel says what it needs.
  const panelInstanceIds = useMemo(() => {
    if (!props.agentPanels) return undefined;
    const instanceIds = new Set<ProviderInstanceId>();
    for (const entry of instanceEntries) {
      if (props.agentPanels.render(entry, noopRequestClose) != null) {
        instanceIds.add(entry.instanceId);
      }
    }
    return instanceIds.size > 0 ? instanceIds : undefined;
  }, [instanceEntries, props.agentPanels]);

  const pickerInstanceEntries = useMemo(
    () => instanceEntries.filter(isProviderInstancePickerVisible),
    [instanceEntries],
  );
  // An agent a line, its accounts under its head: the one each opens on lists its models.
  const agents = useMemo(
    () => pickerAgents(pickerInstanceEntries, props.activeInstanceId, panelInstanceIds),
    [panelInstanceIds, pickerInstanceEntries, props.activeInstanceId],
  );
  // Each agent's models once, of the account it opens on (and of the one shown, if another).
  const listedInstanceIds = useMemo(
    () => new Set([...agents.map((agent) => agent.chosen.instanceId), selectedInstanceId]),
    [agents, selectedInstanceId],
  );

  // Flatten models into a searchable array. One pass over the
  // instance-keyed map; each model carries its instance id + driver kind
  // so the list row can render the right icon and display name without
  // another lookup.
  const flatModels = useMemo(() => {
    const out: ModelPickerItem[] = [];
    for (const [instanceId, models] of modelOptionsByInstance) {
      const entry = entryByInstanceId.get(instanceId);
      if (!entry) {
        // Instance disappeared between renders (configuration change). Skip
        // its models — stale options shouldn't appear in the picker.
        continue;
      }
      if (
        !listedInstanceIds.has(instanceId) ||
        isModelPickerEntryPaneled(entry, props.agentPanels)
      ) {
        continue;
      }
      for (const model of models) {
        if (
          !shouldIncludeModelPickerOption({
            entry,
            option: model,
            activeInstanceId: props.activeInstanceId,
            activeModel: activeModelSlug,
          })
        ) {
          continue;
        }
        out.push({
          slug: model.slug,
          name: model.name,
          ...(model.shortName ? { shortName: model.shortName } : {}),
          ...(model.description ? { description: model.description } : {}),
          ...(model.subProvider ? { subProvider: model.subProvider } : {}),
          ...(model.badge ? { badge: model.badge } : {}),
          ...(model.isLegacy ? { isLegacy: true } : {}),
          ...(model.isUnavailable ? { isUnavailable: true } : {}),
          ...(model.textOnly ? { textOnly: true } : {}),
          instanceId,
          driverKind: entry.driverKind,
          instanceDisplayName: entry.displayName,
          ...(entry.continuationGroupKey
            ? { continuationGroupKey: entry.continuationGroupKey }
            : {}),
        });
      }
    }
    return out;
  }, [
    modelOptionsByInstance,
    entryByInstanceId,
    listedInstanceIds,
    props.activeInstanceId,
    props.agentPanels,
    activeModelSlug,
  ]);

  const isSearching = searchQuery.trim().length > 0;
  const limitClock = useAgentLimitClock();
  const otherAgents = useMemo(() => {
    const ready: Array<PickerAgent> = [];
    // Nobody can run it here yet: it waits on a sign-in, in Add an account.
    const waiting: Array<PickerAgent> = [];
    // Signed in but unable to run: listed, standing off, with its Mate's reason.
    const cannotRun: Array<{ readonly agent: PickerAgent; readonly reason: string }> = [];
    for (const agent of agents) {
      if (agent.driverKind === activeEntry?.driverKind) continue;
      if (agent.runs) ready.push(agent);
      else if (selectableUnavailableInstanceIds?.has(agent.chosen.instanceId)) waiting.push(agent);
      else {
        const reason = cannotRunReason(agent.chosen);
        if (reason !== null) cannotRun.push({ agent, reason });
      }
    }
    return { ready, waiting, cannotRun };
  }, [activeEntry?.driverKind, agents, selectableUnavailableInstanceIds]);

  // Filter models based on search query and selected instance
  const filteredModels = useMemo(() => {
    let result = flatModels;

    // Apply tokenized fuzzy search across the combined provider/model search fields.
    if (searchQuery.trim()) {
      const rankedMatches = result.flatMap((model) => {
        const isFavorite = favoritesSet.has(providerModelKey(model.instanceId, model.slug));
        const match = scoreModelPickerSearch(
          {
            name: model.name,
            ...(model.shortName ? { shortName: model.shortName } : {}),
            ...(model.subProvider ? { subProvider: model.subProvider } : {}),
            driverKind: model.driverKind,
            providerDisplayName: model.instanceDisplayName,
            isFavorite,
          },
          searchQuery,
        );
        if (match === null) return [];
        const tieBreaker = buildModelPickerSearchText({
          name: model.name,
          ...(model.shortName ? { shortName: model.shortName } : {}),
          ...(model.subProvider ? { subProvider: model.subProvider } : {}),
          driverKind: model.driverKind,
          providerDisplayName: model.instanceDisplayName,
        });
        return [{ model, ...match, isFavorite, tieBreaker }];
      });

      return rankedMatches
        .toSorted((a, b) => {
          // A legacy model never stands over a current one: Enter picks the first match.
          if (a.model.isLegacy !== b.model.isLegacy) return a.model.isLegacy ? 1 : -1;
          // The words as typed beat scattered letters: "sol" is GPT-6.2 Sol, whichever agent runs.
          if (a.literal !== b.literal) return a.literal ? -1 : 1;
          // The agent the conversation runs on comes first: another one is a bigger step.
          const aHere = a.model.instanceId === props.activeInstanceId;
          if (aHere !== (b.model.instanceId === props.activeInstanceId)) return aHere ? -1 : 1;
          const scoreDelta = a.score - b.score;
          if (scoreDelta !== 0) {
            return scoreDelta;
          }
          if (a.isFavorite !== b.isFavorite) {
            return a.isFavorite ? -1 : 1;
          }
          return a.tieBreaker.localeCompare(b.tieBreaker);
        })
        .map((rankedModel) => rankedModel.model);
    }

    // At home a starred model stands in the list whichever agent runs it, one press away.
    result = result.filter(
      (m) =>
        m.instanceId === selectedInstanceId ||
        (atHome && favoritesSet.has(providerModelKey(m.instanceId, m.slug))),
    );

    return sortProviderModelItems(result, {
      favoriteModelKeys: favoritesSet,
      groupFavorites: true,
      instanceOrder: [],
    });
  }, [atHome, favoritesSet, flatModels, props.activeInstanceId, searchQuery, selectedInstanceId]);

  // An older model the conversation runs on stands among the current ones, so its check is in sight;
  // a starred one stands first among them, as its star says.
  const [currentModels, olderModels] = useMemo(() => {
    const older = (model: ModelPickerItem) =>
      model.isLegacy === true && !favoritesSet.has(providerModelKey(model.instanceId, model.slug));
    return [
      filteredModels.filter(
        (model) =>
          !older(model) ||
          (model.instanceId === props.activeInstanceId && model.slug === activeModelSlug),
      ),
      filteredModels.filter(older),
    ];
  }, [activeModelSlug, favoritesSet, filteredModels, props.activeInstanceId]);
  const visibleModels = isSearching
    ? filteredModels
    : step === "older"
      ? olderModels
      : currentModels;
  const offersOlder = !isSearching && step === "models" && olderModels.length > 0;

  const selectedEntry = entryByInstanceId.get(selectedInstanceId);
  const selectedAgent = agents.find((agent) => agent.driverKind === selectedEntry?.driverKind);
  const { onRequestClose } = props;
  const requestClose = useCallback(() => onRequestClose?.(), [onRequestClose]);
  const accounts = usePickerAccounts(props.agentPanels, pickerInstanceEntries, requestClose);
  // Somebody else's account says so on its row, and a second account of the reader's is Add an
  // account's: where this Mate takes one, its row stands alone, with no models under it. A Mate
  // that takes none still offers its own panel's way on.
  const theirsAlone =
    selectedEntry !== undefined &&
    accounts.addAccount !== null &&
    props.agentPanels?.availability(selectedEntry)?.kind === "someone-else";
  // The conversation's own account whose sign-in ended says so on its row, whose press signs it in:
  // no box under it says it again.
  const signsInAlone =
    atHome &&
    selectedEntry !== undefined &&
    (props.agentPanels?.signIn(selectedEntry) ?? null) !== null;
  const selectedInstancePanel =
    selectedEntry === undefined
      ? null
      : theirsAlone || signsInAlone
        ? false
        : (props.agentPanels?.render(selectedEntry, () => props.onRequestClose?.()) ?? null);

  const signInOf: ModelPickerAgentPanels["signIn"] = (entry) => {
    const press = props.agentPanels?.signIn(entry) ?? null;
    if (press === null) return null;
    return () => {
      props.onRequestClose?.();
      press();
    };
  };

  const adding = addWays({
    agents,
    waiting: otherAgents.waiting,
    accounts,
    clock: limitClock,
    signIn: (agent) => signInOf(agent.chosen),
    requestClose,
  });

  const handleModelSelect = useCallback(
    (modelSlug: string, instanceId: ProviderInstanceId, keepsChoices?: boolean) => {
      if (getModelDisabledReason?.(instanceId, modelSlug)) {
        return;
      }
      const options = modelOptionsByInstance.get(instanceId);
      if (!options) {
        return;
      }
      const entry = entryByInstanceId.get(instanceId);
      if (!entry) {
        return;
      }
      // `resolveSelectableModel` uses the driver kind for normalization
      // (slug casing etc.). Custom instances share their driver's
      // normalization rules, so pass the driver kind here.
      const resolvedModel = resolveSelectableModel(entry.driverKind, modelSlug, options);
      if (resolvedModel) {
        onInstanceModelChange(instanceId, resolvedModel, keepsChoices);
      }
    },
    [entryByInstanceId, getModelDisabledReason, modelOptionsByInstance, onInstanceModelChange],
  );

  // Another account of the agent: the same model and effort where its plan has the model, else
  // the plan's own first one.
  const pickAccount = (entry: PickerAgent["chosen"]) => {
    const options = (modelOptionsByInstance.get(entry.instanceId) ?? []).filter(
      (option) => !option.isUnavailable,
    );
    const keeps = options.some((option) => option.slug === activeModelSlug);
    const model = keeps
      ? activeModelSlug
      : (options.find((option) => !option.isLegacy) ?? options[0])?.slug;
    if (model === undefined) goTo(entry.instanceId, "models", true);
    else handleModelSelect(model, entry.instanceId, keeps);
  };

  const toggleFavorite = useCallback(
    (instanceId: ProviderInstanceId, model: string) => {
      const newFavorites = [...favorites];
      const index = newFavorites.findIndex((f) => f.provider === instanceId && f.model === model);
      if (index >= 0) {
        newFavorites.splice(index, 1);
      } else {
        newFavorites.push({ provider: instanceId, model });
      }
      updateSettings({ favorites: newFavorites });
    },
    [favorites, updateSettings],
  );

  const modelJumpCommandByKey = useMemo(() => {
    const mapping = new Map<
      string,
      NonNullable<ReturnType<typeof modelPickerJumpCommandForIndex>>
    >();
    let selectableModelIndex = 0;
    for (const model of visibleModels) {
      if (getModelDisabledReason?.(model.instanceId, model.slug)) {
        continue;
      }
      const jumpCommand = modelPickerJumpCommandForIndex(selectableModelIndex);
      if (!jumpCommand) {
        return mapping;
      }
      mapping.set(modelPickerModelKey(model.instanceId, model.slug), jumpCommand);
      selectableModelIndex += 1;
    }
    return mapping;
  }, [getModelDisabledReason, visibleModels]);
  const modelJumpModelKeys = useMemo(
    () => [...modelJumpCommandByKey.keys()],
    [modelJumpCommandByKey],
  );
  const allItemKeys = useMemo(
    (): string[] => [
      ...flatModels.map((model) => modelPickerModelKey(model.instanceId, model.slug)),
      ...new Set(
        flatModels
          .filter((model) => model.isLegacy)
          .map((model) => modelPickerLegacySectionKey(model.instanceId)),
      ),
    ],
    [flatModels],
  );
  const olderKey = modelPickerLegacySectionKey(selectedInstanceId);
  const filteredItemKeys = useMemo((): string[] => {
    const modelKeys = visibleModels.map((model) =>
      modelPickerModelKey(model.instanceId, model.slug),
    );
    return offersOlder ? [...modelKeys, olderKey] : modelKeys;
  }, [offersOlder, olderKey, visibleModels]);
  const filteredModelByKey = useMemo(
    (): ReadonlyMap<string, ModelPickerItem> =>
      new Map(
        visibleModels.map(
          (model) => [modelPickerModelKey(model.instanceId, model.slug), model] as const,
        ),
      ),
    [visibleModels],
  );
  const [searchHeight, setSearchHeight] = useState(0);
  // The list's height is its first row's, as many times as it has rows: known before they are drawn.
  const [rowHeight, setRowHeight] = useState(MODEL_LIST_ESTIMATED_ITEM_SIZE);
  // The list is unmounted while a provider's own panel shows, so the listener follows it.
  const modelListMounted = selectedInstancePanel === null && step !== "add";
  useLayoutEffect(() => {
    if (!modelListMounted) return;
    const read = () => {
      // The list's own word: it gives its elements to other models as it steps, so an element
      // read here may still be a row of the step before, one line under models of two.
      const first = modelListRef.current?.getState().sizeAtIndex(0) ?? 0;
      if (first > 0) setRowHeight(first);
    };
    read();
    return modelListRef.current?.getState().listen("totalSize", read);
  }, [modelListMounted]);
  // Fit the list to its rows plus LegendList's `py-1.5` (the combobox list's padding is off here).
  const modelListHeight =
    filteredItemKeys.length === 0
      ? 0
      : `calc(${filteredItemKeys.length * rowHeight}px + var(--spacing) * 3)`;
  const updateModelListScrollFades = useCallback(() => {
    const scrollElement = modelListRef.current?.getScrollableNode();
    if (!(scrollElement instanceof HTMLElement)) {
      return;
    }
    const maxScrollOffset = Math.max(0, scrollElement.scrollHeight - scrollElement.clientHeight);
    setShowTopScrollFade(scrollElement.scrollTop > 1);
    setShowBottomScrollFade(maxScrollOffset - scrollElement.scrollTop > 1);
  }, []);
  const modelJumpShortcutContext = useMemo(
    () =>
      ({
        terminalFocus: false,
        terminalOpen: props.terminalOpen,
        modelPickerOpen: true,
      }) as const,
    [props.terminalOpen],
  );
  const modelJumpLabelByKey = useMemo((): ReadonlyMap<string, string> => {
    if (modelJumpCommandByKey.size === 0) {
      return EMPTY_MODEL_JUMP_LABELS;
    }
    const shortcutLabelOptions = {
      platform: navigator.platform,
      context: modelJumpShortcutContext,
    };
    const mapping = new Map<string, string>();
    for (const [modelKey, command] of modelJumpCommandByKey) {
      const label = shortcutLabelForCommand(keybindings, command, shortcutLabelOptions);
      if (label) {
        mapping.set(modelKey, label);
      }
    }
    return mapping.size > 0 ? mapping : EMPTY_MODEL_JUMP_LABELS;
  }, [keybindings, modelJumpCommandByKey, modelJumpShortcutContext]);
  // A few models are read at a glance; typing still finds any of them, of every agent.
  const showsSearch =
    isSearching || (step === "models" && visibleModels.length > LISTED_AT_A_GLANCE);
  // The list keeps a row it has drawn until one of these changes.
  const modelListExtraData = useMemo(
    () => ({
      activeModelKey,
      entryByInstanceId,
      favoritesSet,
      isSearching,
      limitClock,
      modelJumpLabelByKey,
      step,
    }),
    [
      activeModelKey,
      entryByInstanceId,
      favoritesSet,
      isSearching,
      limitClock,
      modelJumpLabelByKey,
      step,
    ],
  );

  useEffect(() => {
    const onWindowKeyDown = (event: globalThis.KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.keyCode === 229 ||
        isCommandPaletteOpen()
      ) {
        return;
      }

      const command = resolveShortcutCommand(event, keybindings, {
        platform: navigator.platform,
        context: modelJumpShortcutContext,
      });
      if (command === "modelPicker.previousProvider" || command === "modelPicker.nextProvider") {
        event.preventDefault();
        event.stopPropagation();
        const next = adjacentModelPickerProvider({
          entries: agents.map((agent) => agent.chosen),
          selectedInstanceId,
          direction: command === "modelPicker.nextProvider" ? 1 : -1,
          selectableUnavailableInstanceIds,
        });
        goTo(next, "models", next !== props.activeInstanceId);
        return;
      }
      const jumpIndex = modelPickerJumpIndexFromCommand(command ?? "");
      if (jumpIndex === null) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();

      const targetModelKey = modelJumpModelKeys[jumpIndex];
      if (!targetModelKey) {
        return;
      }
      const model = parseModelPickerModelKey(targetModelKey);
      if (!model) {
        return;
      }
      handleModelSelect(model.slug, model.instanceId);
    };

    window.addEventListener("keydown", onWindowKeyDown, true);

    return () => {
      window.removeEventListener("keydown", onWindowKeyDown, true);
    };
  }, [
    handleModelSelect,
    goTo,
    keybindings,
    modelJumpModelKeys,
    modelJumpShortcutContext,
    props.activeInstanceId,
    selectableUnavailableInstanceIds,
    selectedInstanceId,
    agents,
  ]);

  useLayoutEffect(() => {
    setShowTopScrollFade(false);
    setShowBottomScrollFade(filteredItemKeys.length > 5);
    let nestedFrame = 0;
    const frame = window.requestAnimationFrame(() => {
      updateModelListScrollFades();
      nestedFrame = window.requestAnimationFrame(updateModelListScrollFades);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(nestedFrame);
    };
  }, [filteredItemKeys, updateModelListScrollFades]);

  return (
    <TooltipProvider delay={0}>
      <div
        className="flex min-h-0 flex-col overflow-hidden"
        ref={frameRef}
        style={goBack === null ? undefined : { maxHeight: `max(${homeHeight}px, 20rem)` }}
      >
        <div
          ref={pickerContentRef}
          className="relative flex min-h-0 w-full flex-col overflow-hidden"
          // Hold the height from when the search started; results scroll instead of resizing.
          style={isSearching ? { height: searchHeight } : undefined}
          data-model-picker-content="true"
          id={MODEL_PICKER_CONTENT_ID}
        >
          {isSearching || step === "add" ? null : selectedEntry === undefined ||
            selectedAgent === undefined ? null : (
            <>
              <ModelPickerAgentHead
                agent={selectedAgent}
                older={step === "older"}
                onBack={goBack}
              />
              {step === "older" ? null : (
                <ModelPickerAccountList
                  rows={accountRows({
                    agent: selectedAgent,
                    shown: selectedEntry,
                    home: atHome,
                    panels: props.agentPanels,
                    accounts,
                    clock: limitClock,
                    cannotRun: cannotRunReason,
                    onPick: pickAccount,
                    onView: (entry) => goTo(entry.instanceId, "models", true),
                    requestClose,
                  })}
                />
              )}
            </>
          )}

          {/* Main content area */}
          {step === "add" && !isSearching ? (
            <ModelPickerAddAccount
              elsewhere={adding.elsewhere}
              onBack={() => goTo(selectedInstanceId, "models", false)}
              onOpen={(agent) => goTo(agent.chosen.instanceId, "models", true)}
              ways={adding.ways}
            />
          ) : selectedInstancePanel === false ? null : selectedInstancePanel !== null ? (
            selectedInstancePanel
          ) : (
            <Combobox
              inline
              items={allItemKeys}
              filteredItems={filteredItemKeys}
              filter={null}
              autoHighlight
              open
              virtualized
              value={activeModelKey}
              onItemHighlighted={(modelKey, eventDetails) => {
                highlightedModelKeyRef.current = typeof modelKey === "string" ? modelKey : null;
                if (eventDetails.reason === "keyboard" && eventDetails.index >= 0) {
                  void modelListRef.current?.scrollIndexIntoView?.({
                    index: eventDetails.index,
                    animated: false,
                  });
                }
              }}
              onValueChange={(modelKey) => {
                if (typeof modelKey !== "string") {
                  return;
                }
                const legacyInstanceId = parseModelPickerLegacySectionKey(modelKey);
                if (legacyInstanceId) {
                  goTo(legacyInstanceId, "older", true);
                  return;
                }
                const model = parseModelPickerModelKey(modelKey);
                if (model) {
                  handleModelSelect(model.slug, model.instanceId);
                }
              }}
            >
              <div
                className={cn(
                  "flex min-h-0 flex-col overflow-hidden",
                  // The accounts above it are the agent's, the models below the one picked's.
                  !isSearching && step === "models" && "border-rule border-t",
                )}
              >
                {/* Search bar */}
                <div
                  className={showsSearch ? "border-b border-rule py-1.5 ps-1.5 pe-3.5" : "sr-only"}
                >
                  <div>
                    <ComboboxInput
                      ref={searchInputRef}
                      placeholder="Search all models"
                      showTrigger={false}
                      startAddon={
                        <SearchIcon className="-translate-x-0.5 size-4 shrink-0 text-muted-foreground opacity-70" />
                      }
                      value={searchQuery}
                      onChange={(e) => {
                        if (!isSearching) {
                          setSearchHeight(pickerContentRef.current?.offsetHeight ?? 0);
                        }
                        setSearchQuery(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        // Confirming an IME candidate must not pick a model or close the picker.
                        if (e.nativeEvent.isComposing || e.keyCode === 229) {
                          (
                            e as typeof e & { preventBaseUIHandler?: () => void }
                          ).preventBaseUIHandler?.();
                          e.stopPropagation();
                          return;
                        }
                        if (
                          goBack !== null &&
                          !isSearching &&
                          !e.altKey &&
                          !e.ctrlKey &&
                          !e.metaKey &&
                          e.key === "ArrowLeft"
                        ) {
                          e.preventDefault();
                          e.stopPropagation();
                          goBack();
                          return;
                        }
                        if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          props.onRequestClose?.();
                          return;
                        }
                        if (e.key === "Enter" && highlightedModelKeyRef.current) {
                          (
                            e as typeof e & { preventBaseUIHandler?: () => void }
                          ).preventBaseUIHandler?.();
                          e.preventDefault();
                          e.stopPropagation();
                          const legacyInstanceId = parseModelPickerLegacySectionKey(
                            highlightedModelKeyRef.current,
                          );
                          if (legacyInstanceId) {
                            goTo(legacyInstanceId, "older", true);
                            return;
                          }
                          const model = parseModelPickerModelKey(highlightedModelKeyRef.current);
                          if (model) {
                            handleModelSelect(model.slug, model.instanceId);
                          }
                          return;
                        }
                        e.stopPropagation();
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      size="sm"
                      unstyled
                    />
                  </div>
                </div>

                {/* Model list */}
                <div
                  className={cn(
                    "relative min-h-0 overflow-hidden pr-px",
                    // At home the effort and the other agents keep their room under it.
                    !isSearching && goBack === null && "max-h-72",
                  )}
                  style={{ height: modelListHeight }}
                >
                  <ComboboxListVirtualized aria-label="Models" flush>
                    <LegendList<string>
                      ref={modelListRef}
                      data={filteredItemKeys}
                      extraData={modelListExtraData}
                      keyExtractor={(modelKey) => modelKey}
                      renderItem={({ item: modelKey, index }) => {
                        if (modelKey === olderKey) {
                          return (
                            <ComboboxItem
                              index={index}
                              value={modelKey}
                              className="min-h-8 w-full cursor-pointer"
                            >
                              <Text variant="description">{`Older models (${String(olderModels.length)})`}</Text>
                              <ChevronRightIcon className="ms-auto size-4 text-muted-foreground" />
                            </ComboboxItem>
                          );
                        }
                        const model = filteredModelByKey.get(modelKey);
                        if (!model) {
                          return null;
                        }
                        const disabledReason =
                          getModelDisabledReason?.(model.instanceId, model.slug) ?? null;
                        return (
                          <ModelListRow
                            key={modelKey}
                            index={index}
                            model={model}
                            instanceId={model.instanceId}
                            driverKind={model.driverKind}
                            providerDisplayName={model.instanceDisplayName}
                            isFavorite={favoritesSet.has(
                              providerModelKey(model.instanceId, model.slug),
                            )}
                            isSelected={modelKey === activeModelKey}
                            showProvider={isSearching || model.instanceId !== selectedInstanceId}
                            showNewBadge={model.badge === "new"}
                            unavailable={model.isUnavailable === true}
                            jumpLabel={modelJumpLabelByKey.get(modelKey) ?? null}
                            disabledReason={disabledReason}
                            limit={modelLimitLeft(
                              entryByInstanceId.get(model.instanceId)?.snapshot.usageLimits,
                              model.slug,
                              limitClock,
                            )}
                            onToggleFavorite={() => toggleFavorite(model.instanceId, model.slug)}
                          />
                        );
                      }}
                      estimatedItemSize={rowHeight}
                      drawDistance={480}
                      recycleItems
                      contentContainerClassName="pl-2 pr-px"
                      onLayout={updateModelListScrollFades}
                      onScroll={updateModelListScrollFades}
                      className={cn(
                        "scrollbar-gutter-stable h-full overflow-x-hidden overscroll-y-contain py-1.5 [&::-webkit-scrollbar-track]:my-2",
                        getVirtualizedScrollFadeClassName({
                          top: showTopScrollFade,
                          bottom: showBottomScrollFade,
                        }),
                      )}
                    />
                  </ComboboxListVirtualized>
                </div>
                <ComboboxEmpty>
                  {isSearching
                    ? "No model matches."
                    : ((selectedEntry === undefined ? null : cannotRunReason(selectedEntry)) ??
                      "No models to pick from.")}
                </ComboboxEmpty>
              </div>
            </Combobox>
          )}
          {isSearching || goBack !== null ? null : (
            <ModelPickerOtherAgents
              cannotRun={otherAgents.cannotRun}
              onAdd={
                adding.elsewhere.length + adding.ways.length > 0
                  ? () => goTo(selectedInstanceId, "add", true)
                  : null
              }
              onOpen={(agent) => goTo(agent.chosen.instanceId, "models", true)}
              ready={otherAgents.ready.map((agent) => ({
                agent,
                left: agentPlanLeft(agent.chosen.snapshot, limitClock)?.words ?? null,
              }))}
            />
          )}
          {atHome ||
          isSearching ||
          selectedInstancePanel !== null ||
          props.runsOn === null ? null : (
            <p className="shrink-0 border-rule border-t px-4 py-2.5">
              <Text variant="note">
                {`Your next message goes to ${
                  selectedEntry?.driverKind === activeEntry?.driverKind
                    ? (selectedEntry?.snapshot.auth.email ?? selectedEntry?.displayName ?? "it")
                    : (selectedAgent?.name ?? "it")
                }.`}
              </Text>
            </p>
          )}
        </div>
        {atHome && step === "models" && selectedInstancePanel === null ? props.beside : null}
      </div>
    </TooltipProvider>
  );
});
