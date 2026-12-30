import {
  ANTIGRAVITY_DEFAULT_MODEL,
  type ProviderInstanceId,
  type ResolvedKeybindingsConfig,
  type ServerProvider,
} from "@t3tools/contracts";
import { ChevronDownIcon, ZapIcon } from "lucide-react";
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { cn } from "~/lib/utils";
import { keptChoices, type KeptChoices } from "./ModelPickerAccounts.logic";
import { ModelPickerContent, resolveModelPickerSelectedModel } from "./ModelPickerContent";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import {
  ModelEsque,
  getTriggerDisplayModelLabel,
  getTriggerDisplayModelName,
} from "./providerIconUtils";
import { shouldShowInstanceBadge, type ProviderInstanceEntry } from "../../providerInstances";
import { hasRuntimeModelCatalog } from "../../providerModels";
import {
  composerModelControlLabel,
  composerModelControlText,
  type ComposerModelControlLabel,
} from "./ComposerModelControl.logic";
import { shortcutLabelForCommand } from "../../keybindings";
import { composerControl, type ComposerControlLook } from "@t3tools/client-runtime/data";
import { providerAvailability } from "./providerAvailability.logic";
import { useAgentLimitClock } from "./agentUsageLimit";
import { AvailabilityDot, AvailabilityNote, availabilityName } from "./AgentAvailability";

/**
 * The composer's one quiet control (C4): the trigger says the model and its
 * effort, "Sonnet 5 · High", and the menu holds `choices` — the effort, the
 * model's other choices and the access — beside the models.
 */
interface ProviderModelPickerComposer {
  /** The model's options as chosen now, and whether the prompt sets the effort. */
  readonly traits: Pick<
    Parameters<typeof composerModelControlLabel>[0],
    "descriptors" | "ultrathinkPromptControlled"
  >;
  readonly choices: ReactNode;
  /** The composer shortcuts that open it (`composer.effort`, and `composer.mode` while access has no control of its own). */
  readonly shortcuts: string;
}

export const ProviderModelPicker = memo(function ProviderModelPicker(props: {
  /**
   * The instance currently selected in the composer. Drives the trigger
   * icon, label and the default-highlighted combobox row.
   */
  activeInstanceId: ProviderInstanceId;
  model: string;
  /** The instance a started conversation runs on now: another instance continues it. */
  runsOn?: ProviderInstanceId | null;
  /** The agents the picker lists, a line each, and where their display names are read. */
  instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  keybindings?: ResolvedKeybindingsConfig;
  modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  activeProviderIconClassName?: string;
  /** The composer's one control: its label and menu (see `ProviderModelPickerComposer`). */
  composer?: ProviderModelPickerComposer;
  disabled?: boolean;
  /**
   * The catalog is still unread: reserve the control without inventing a label.
   */
  catalogPending?: boolean;
  /** Local conversation identity; supplies no display evidence. */
  rememberAs?: string | undefined;
  terminalOpen?: boolean;
  open?: boolean;
  triggerAriaLabel?: string;
  /**
   * Replaces the trigger's visible text (e.g. "Sign this Mate in" when
   * nothing is selected because no agent is runnable, D6) without touching
   * the icon or badge, which already render nothing for an unmatched
   * `activeInstanceId`.
   */
  triggerLabelOverride?: string;
  onOpenChange?: (open: boolean) => void;
  /**
   * The status of the agent the conversation runs on, as admission reads it: when it is not fully
   * available, the control carries a dot in its tone and its menu says why (S6).
   */
  agentStatus?: ServerProvider | null;
  getModelDisabledReason?: (instanceId: ProviderInstanceId, model: string) => string | null;
  /** What an agent with no models to pick from shows (`ModelPickerContent`). */
  agentPanels?: ComponentProps<typeof ModelPickerContent>["agentPanels"];
  /** Where the keyboard starts when it opens (`ModelPickerContent`). */
  startOn?: "models" | "effort" | "access";
  /**
   * `options`: the model's choices as they stand, carried to another account of the agent on the
   * same model; absent for any other pick, which starts on the model's own defaults.
   */
  onInstanceModelChange: (
    instanceId: ProviderInstanceId,
    model: string,
    options?: KeptChoices,
  ) => void;
}) {
  const [uncontrolledIsMenuOpen, setUncontrolledIsMenuOpen] = useState(false);
  const isMenuOpen = props.open ?? uncontrolledIsMenuOpen;
  const menuRef = useRef<HTMLDivElement>(null);

  // Resolve the active instance entry by exact routing key. The composer
  // resolves fallbacks before rendering this component; if the selected
  // instance disappears, do not infer a replacement from its driver kind.
  const activeEntry = useMemo(() => {
    return (
      props.instanceEntries.find((entry) => entry.instanceId === props.activeInstanceId) ?? null
    );
  }, [props.activeInstanceId, props.instanceEntries]);

  const activeInstanceId = props.activeInstanceId;
  const selectedInstanceOptions = props.modelOptionsByInstance.get(activeInstanceId) ?? [];
  // Account-specific catalogs must keep the selected model label while unavailable.
  const selectedModel =
    resolveModelPickerSelectedModel({
      driverKind: activeEntry?.driverKind,
      model: props.model,
      options: selectedInstanceOptions,
    }) ??
    (hasRuntimeModelCatalog(activeEntry?.driverKind) ? undefined : selectedInstanceOptions[0]);
  const triggerTitle =
    props.triggerLabelOverride ??
    (selectedModel
      ? getTriggerDisplayModelName(selectedModel)
      : props.model === ANTIGRAVITY_DEFAULT_MODEL
        ? "Choose model"
        : props.model || "Choose model");
  const triggerLabel =
    props.triggerLabelOverride ??
    (selectedModel
      ? `${getTriggerDisplayModelLabel(selectedModel)}${selectedModel.isUnavailable ? " (Unavailable)" : ""}`
      : triggerTitle);
  const showInstanceBadge =
    activeEntry !== null && shouldShowInstanceBadge(activeEntry, props.instanceEntries);
  const composerLabel: ComposerModelControlLabel | null =
    props.composer === undefined || activeEntry === null
      ? null
      : props.triggerLabelOverride !== undefined || selectedModel === undefined
        ? { model: triggerTitle, traits: [], fast: false }
        : composerModelControlLabel({
            provider: activeEntry.driverKind,
            modelName: triggerTitle,
            ...props.composer.traits,
          });

  const resolvedLook: ComposerControlLook | null =
    props.composer !== undefined &&
    activeEntry !== null &&
    composerLabel !== null &&
    selectedModel !== undefined &&
    props.triggerLabelOverride === undefined
      ? {
          driverKind: activeEntry.driverKind,
          displayName: activeEntry.displayName,
          accentColor: activeEntry.accentColor,
          label: composerLabel,
        }
      : null;
  const control = composerControl({
    resolved: resolvedLook,
    pending: props.catalogPending === true,
  });
  const look = control.kind === "known" ? control.look : null;
  const limitClock = useAgentLimitClock();
  const availabilityOfAgent = providerAvailability(props.agentStatus ?? null, limitClock);
  const availability =
    availabilityOfAgent?.instanceId === activeInstanceId ? availabilityOfAgent : null;

  const setIsMenuOpen = (open: boolean) => {
    props.onOpenChange?.(open);
    if (props.open === undefined) {
      setUncontrolledIsMenuOpen(open);
    }
  };

  useEffect(() => {
    if (!isMenuOpen) {
      return;
    }

    const { documentElement, body } = document;
    const previousDocumentOverscrollBehavior = documentElement.style.overscrollBehavior;
    const previousBodyOverflow = body.style.overflow;
    const previousBodyPaddingRight = body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - documentElement.clientWidth;

    documentElement.style.overscrollBehavior = "contain";
    body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }

    // The wheel and a touch drag scroll what the open menu holds — its model
    // list and, in the composer, the choices beside it — and nothing behind it.
    const shouldAllowOverlayScroll = (target: EventTarget | null) => {
      return target instanceof Node && menuRef.current?.contains(target) === true;
    };
    const preventBackgroundWheel = (event: WheelEvent) => {
      if (shouldAllowOverlayScroll(event.target)) {
        return;
      }
      event.preventDefault();
    };
    const preventBackgroundTouchMove = (event: TouchEvent) => {
      if (shouldAllowOverlayScroll(event.target)) {
        return;
      }
      event.preventDefault();
    };

    document.addEventListener("wheel", preventBackgroundWheel, { capture: true, passive: false });
    document.addEventListener("touchmove", preventBackgroundTouchMove, {
      capture: true,
      passive: false,
    });

    return () => {
      document.removeEventListener("wheel", preventBackgroundWheel, { capture: true });
      document.removeEventListener("touchmove", preventBackgroundTouchMove, { capture: true });
      documentElement.style.overscrollBehavior = previousDocumentOverscrollBehavior;
      body.style.overflow = previousBodyOverflow;
      body.style.paddingRight = previousBodyPaddingRight;
    };
  }, [isMenuOpen]);

  const handleInstanceModelChange = (
    instanceId: ProviderInstanceId,
    model: string,
    keepsChoices?: boolean,
  ) => {
    if (props.disabled) return;
    const descriptors = keepsChoices === true ? props.composer?.traits.descriptors : undefined;
    props.onInstanceModelChange(
      instanceId,
      model,
      descriptors === undefined ? undefined : keptChoices(descriptors),
    );
    setIsMenuOpen(false);
  };

  const shortcutLabel = props.keybindings
    ? shortcutLabelForCommand(props.keybindings, "modelPicker.toggle")
    : null;
  const triggerTooltipContent = shortcutLabel ? `${triggerLabel} · ${shortcutLabel}` : triggerLabel;

  const content = (
    <ModelPickerContent
      activeInstanceId={activeInstanceId}
      model={props.model}
      runsOn={props.runsOn ?? null}
      instanceEntries={props.instanceEntries}
      {...(props.keybindings ? { keybindings: props.keybindings } : {})}
      modelOptionsByInstance={props.modelOptionsByInstance}
      terminalOpen={props.terminalOpen ?? false}
      onRequestClose={() => setIsMenuOpen(false)}
      {...(props.getModelDisabledReason
        ? { getModelDisabledReason: props.getModelDisabledReason }
        : {})}
      {...(props.agentPanels ? { agentPanels: props.agentPanels } : {})}
      {...(props.startOn ? { startOn: props.startOn } : {})}
      beside={props.composer?.choices}
      onInstanceModelChange={handleInstanceModelChange}
    />
  );

  if (props.composer !== undefined) {
    const shownLabel = control.kind === "unknown" ? null : (look?.label ?? composerLabel);
    const text =
      control.kind === "unknown"
        ? "Reading models…"
        : shownLabel === null
          ? triggerLabel
          : composerModelControlText(shownLabel);
    const icon =
      look !== null ? (
        <ProviderInstanceIcon
          driverKind={look.driverKind}
          displayName={look.displayName}
          accentColor={look.accentColor}
          showBadge={look === resolvedLook && showInstanceBadge}
          className="size-3.5"
          iconClassName={cn("size-3.5", props.activeProviderIconClassName)}
          indicatorBackground="var(--contrast-input)"
        />
      ) : control.kind !== "unknown" && activeEntry ? (
        <ProviderInstanceIcon
          driverKind={activeEntry.driverKind}
          displayName={activeEntry.displayName}
          accentColor={activeEntry.accentColor}
          showBadge={showInstanceBadge}
          className="size-3.5"
          iconClassName={cn("size-3.5", props.activeProviderIconClassName)}
          indicatorBackground="var(--contrast-input)"
        />
      ) : null;
    return (
      <Popover
        open={isMenuOpen}
        onOpenChange={(open) => {
          if (props.disabled) {
            setIsMenuOpen(false);
            return;
          }
          setIsMenuOpen(open);
        }}
      >
        <PopoverTrigger
          render={
            <Button
              aria-label={availabilityName(props.triggerAriaLabel ?? text, availability)}
              className="min-w-0 shrink"
              data-chat-provider-model-picker="true"
              data-composer-shortcut={props.composer.shortcuts}
              // Unknown catalog evidence reserves the control and keeps its menu shut.
              disabled={props.disabled === true && props.catalogPending !== true}
              aria-disabled={props.catalogPending === true || undefined}
              size="sm"
              variant="ghost-muted"
            />
          }
        >
          {availability === null ? (
            icon
          ) : (
            <span className="relative inline-flex shrink-0 [--mark-ground:var(--contrast-input)]">
              {icon}
              <AvailabilityDot availability={availability} corner />
            </span>
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  // Room held without a word: neither its name nor its press is known yet.
                  className={cn("min-w-0 truncate", control.kind === "unknown" && "invisible")}
                />
              }
            >
              {control.kind === "unknown"
                ? "Reading models…"
                : shownLabel === null
                  ? triggerTitle
                  : shownLabel.model}
            </TooltipTrigger>
            <TooltipPopup side="top">
              {control.kind === "unknown" ? "Reading models…" : triggerTooltipContent}
            </TooltipPopup>
          </Tooltip>
          {shownLabel === null || shownLabel.traits.length === 0 ? null : (
            // Where the trigger is short of room the traits give way first, then the model's name:
            // the weight leaves the name less than a layout unit until the traits are gone.
            <span className="min-w-0 shrink-10000 truncate">
              {`· ${shownLabel.traits.join(" · ")}`}
            </span>
          )}
          {shownLabel?.fast ? (
            <ZapIcon aria-label="Fast mode on" className="size-3.5 shrink-0 fill-current" />
          ) : null}
          {selectedModel?.isUnavailable ? (
            <Badge tone="neutral" size="sm">
              Unavailable
            </Badge>
          ) : null}
          {selectedModel?.textOnly ? (
            <Badge tone="neutral" size="sm">
              Text only
            </Badge>
          ) : null}
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(control.kind === "unknown" && "invisible")}
          />
        </PopoverTrigger>
        <PopoverPopup
          align="start"
          aria-label="Choose a model"
          className="before:hidden"
          padding="none"
          ref={menuRef}
          steady
        >
          {/* The note and the menu share the room the popup has: the list scrolls inside it. */}
          <div className="flex max-h-[var(--available-height,100vh)] flex-col">
            {availability === null ? null : (
              <AvailabilityNote availability={availability} onOpenSetup={null} />
            )}
            {/* One column: the agent and its models, the other agents, then the effort and what else
                the next message runs with, nearest the control that opened it. */}
            <div className="flex min-h-0 w-92 max-w-full max-sm:pointer-coarse:w-full flex-initial flex-col overflow-y-auto">
              {content}
            </div>
          </div>
        </PopoverPopup>
      </Popover>
    );
  }

  return (
    <Popover
      open={isMenuOpen}
      onOpenChange={(open) => {
        if (props.disabled) {
          setIsMenuOpen(false);
          return;
        }
        setIsMenuOpen(open);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            aria-label={props.triggerAriaLabel}
            data-chat-provider-model-picker="true"
            className="min-w-0 shrink-0 justify-between"
            disabled={props.disabled}
            size="sm"
            variant="ghost-muted"
          />
        }
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          {activeEntry ? (
            <ProviderInstanceIcon
              driverKind={activeEntry.driverKind}
              displayName={activeEntry.displayName}
              accentColor={activeEntry.accentColor}
              showBadge={showInstanceBadge}
              className="size-4"
              iconClassName={cn("size-4", props.activeProviderIconClassName)}
              indicatorBackground="var(--contrast-input)"
              badgeClassName={cn(
                "right-[-0.125rem] bottom-[-0.125rem] h-3 min-w-3",
                "px-0.5 text-5xs",
              )}
            />
          ) : null}
          <Tooltip>
            <TooltipTrigger render={<span className="min-w-0 flex-1 overflow-hidden truncate" />}>
              {triggerTitle}
            </TooltipTrigger>
            <TooltipPopup side="top">{triggerTooltipContent}</TooltipPopup>
          </Tooltip>
          {selectedModel?.isUnavailable ? (
            <Badge tone="neutral" size="sm">
              Unavailable
            </Badge>
          ) : null}
          {selectedModel?.textOnly ? (
            <Badge tone="neutral" size="sm">
              Text only
            </Badge>
          ) : null}
        </span>
        <span aria-hidden="true" className="flex items-center">
          <ChevronDownIcon />
        </span>
      </PopoverTrigger>
      <PopoverPopup
        align="start"
        aria-label="Choose a model"
        className="before:hidden"
        padding="none"
        ref={menuRef}
      >
        {content}
      </PopoverPopup>
    </Popover>
  );
});
