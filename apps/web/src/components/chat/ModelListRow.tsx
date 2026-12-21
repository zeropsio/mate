import type { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts";
import { memo } from "react";
import { CheckIcon, StarIcon } from "lucide-react";
import {
  getTriggerDisplayModelName,
  type ModelEsque,
  PROVIDER_ICON_BY_PROVIDER,
  withoutAgentName,
} from "./providerIconUtils";
import { ComboboxItem } from "../ui/combobox";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Kbd } from "../ui/kbd";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { cn } from "~/lib/utils";
import { modelPickerModelKey } from "./modelPickerKeys";

/**
 * A model as one line: its name as the composer's control says it, what it is for in its maker's
 * words, and a check on the one that runs the next message. Its star shows under the cursor and
 * stays on a starred one.
 */
export const ModelListRow = memo(function ModelListRow(props: {
  index: number;
  model: ModelEsque;
  /** Instance the model belongs to — the routing key used in combobox values. */
  instanceId: ProviderInstanceId;
  /** Driver kind of the instance — used for the provider icon glyph. */
  driverKind: ProviderDriverKind;
  /**
   * The instance's configured `displayName`, so custom instances like
   * "Codex Personal" render with their user-authored label.
   */
  providerDisplayName: string;
  isFavorite: boolean;
  isSelected: boolean;
  /** Another agent's model than the list's own (a starred one, a search): the row says whose. */
  showProvider: boolean;
  showNewBadge?: boolean;
  unavailable?: boolean;
  jumpLabel?: string | null;
  disabledReason?: string | null;
  onToggleFavorite: () => void;
}) {
  const ProviderIcon = PROVIDER_ICON_BY_PROVIDER[props.driverKind] ?? null;
  // Where the model's source is the coding agent's own (OpenCode's own models), it is said once.
  const { subProvider } = props.model;
  const source =
    subProvider &&
    subProvider.localeCompare(props.providerDisplayName, undefined, { sensitivity: "base" }) !== 0
      ? subProvider
      : null;
  const line = props.showProvider
    ? [props.providerDisplayName, source].filter((part) => part !== null).join(" · ")
    : (props.model.description ?? source ?? "");

  const row = (
    <ComboboxItem
      index={props.index}
      value={modelPickerModelKey(props.instanceId, props.model.slug)}
      disabled={Boolean(props.disabledReason)}
      className={cn(
        "group relative min-h-8 w-full !min-w-0 max-w-full cursor-pointer",
        props.disabledReason &&
          "data-disabled:pointer-events-auto data-disabled:cursor-not-allowed",
      )}
    >
      {props.showProvider && ProviderIcon ? <ProviderIcon className="size-3.5 shrink-0" /> : null}
      <span className="min-w-20 max-w-3/4 shrink-0 truncate font-medium">
        {withoutAgentName(getTriggerDisplayModelName(props.model), props.driverKind)}
      </span>
      {props.showNewBadge ? (
        <Badge aria-label="New model" tone="info">
          New
        </Badge>
      ) : null}
      {props.unavailable ? (
        <Badge tone="neutral" size="sm">
          Unavailable
        </Badge>
      ) : null}
      {props.model.textOnly ? (
        <Badge tone="neutral" size="sm">
          Text only
        </Badge>
      ) : null}
      <span className="min-w-0 flex-1 truncate">
        <Text variant="meta">{line}</Text>
      </span>
      {props.jumpLabel ? <Kbd>{props.jumpLabel}</Kbd> : null}
      <span
        className={cn(
          "-my-1 flex shrink-0 transition-opacity duration-150 ease-out-strong",
          !props.isFavorite &&
            "opacity-0 focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100",
        )}
      >
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={(event) => {
                  event.stopPropagation();
                  props.onToggleFavorite();
                }}
                onKeyDown={(event) => {
                  event.stopPropagation();
                }}
                disabled={Boolean(props.disabledReason)}
                aria-label={props.isFavorite ? "Remove star" : "Star"}
              >
                <StarIcon className={cn(props.isFavorite && "fill-current text-warning")} />
              </Button>
            }
          />
          <TooltipPopup side="top" align="center">
            {props.isFavorite ? "No longer listed first" : "Lists it first, from every agent"}
          </TooltipPopup>
        </Tooltip>
      </span>
      <span className="flex size-4 shrink-0 items-center justify-center">
        {props.isSelected ? <CheckIcon aria-hidden className="size-4 text-foreground" /> : null}
      </span>
    </ComboboxItem>
  );

  if (!props.disabledReason) {
    return row;
  }

  return (
    <Tooltip>
      <TooltipTrigger render={row} />
      <TooltipPopup variant="rich" side="left" align="center">
        {props.disabledReason}
      </TooltipPopup>
    </Tooltip>
  );
});
