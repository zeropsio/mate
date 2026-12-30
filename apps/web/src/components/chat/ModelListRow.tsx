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
import { Kbd } from "../ui/kbd";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger, TooltipWhole } from "../ui/tooltip";
import { cn } from "~/lib/utils";
import { modelPickerModelKey } from "./modelPickerKeys";

/** What a model is for, past this many letters, is cut to its first clause: its row holds no more. */
const LINE_FITS = 34;

/** "Fast, go-to model for coding and everyday work" as its row says it: "Fast, go-to model". */
function firstClause(line: string): string {
  if (line.length <= LINE_FITS) return line;
  const end = line.search(/ (?:for|that|with|when|which) /u);
  return end < 8 ? line : line.slice(0, end);
}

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
  /** A limit of this model alone, once it runs low (`modelLimitLeft`): said in place of what it is for. */
  limit?: { readonly left: number; readonly words: string } | null;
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
  const name = withoutAgentName(getTriggerDisplayModelName(props.model), props.driverKind);
  // Said whole before what the model is for, which gives way first: it may not run at all, or it
  // cannot see a picture the person sends.
  const fact = props.unavailable ? "Unavailable" : props.model.textOnly ? "Text only" : null;
  const whole = [
    props.showProvider ? props.providerDisplayName : null,
    props.showProvider ? source : (props.model.description ?? source),
  ]
    .filter((part) => part !== null && part !== undefined)
    .join(" · ");
  const line = props.showProvider ? whole : firstClause(whole);
  const limit = props.showProvider ? null : (props.limit ?? null);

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
      {/* On a phone the name has the row's width, what the model is for under it. */}
      <span className="flex min-w-0 flex-1 items-center gap-2 max-sm:pointer-coarse:flex-col max-sm:pointer-coarse:items-start max-sm:pointer-coarse:gap-0">
        <TooltipWhole render={<span className="min-w-24 max-w-full truncate font-medium" />}>
          {name}
        </TooltipWhole>
        {fact === null && line === "" && limit === null ? null : (
          <span className="contents max-sm:pointer-coarse:flex max-sm:pointer-coarse:max-w-full max-sm:pointer-coarse:gap-2">
            {fact === null ? null : (
              <span className="shrink-0">
                <Text variant="meta">{fact}</Text>
              </span>
            )}
            {limit !== null ? (
              <span className="min-w-0 flex-1 truncate">
                <Text variant="meta">
                  <span
                    className={
                      limit.left === 0 ? "text-status-failed-text" : "text-status-attention-text"
                    }
                  >
                    {limit.words}
                  </span>
                </Text>
              </span>
            ) : line === "" ? null : line === whole ? (
              <TooltipWhole render={<span className="min-w-0 flex-1 truncate" />}>
                <Text variant="meta">{line}</Text>
              </TooltipWhole>
            ) : (
              <Tooltip>
                <TooltipTrigger render={<span className="min-w-0 flex-1 truncate" />}>
                  <Text variant="meta">{line}</Text>
                </TooltipTrigger>
                <TooltipPopup>{whole}</TooltipPopup>
              </Tooltip>
            )}
          </span>
        )}
      </span>
      {props.jumpLabel ? <Kbd>{props.jumpLabel}</Kbd> : null}
      <span className="group/star relative -my-1 flex shrink-0 items-center gap-1 pointer-coarse:order-last">
        {/* The star's own place says New until the star is wanted there; a finger sees both. */}
        {props.showNewBadge && !props.isFavorite ? (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-medium text-caption text-status-busy-text transition-opacity duration-150 ease-out-strong group-focus-within/star:opacity-0 group-hover:opacity-0 pointer-coarse:static pointer-coarse:opacity-100">
            New
          </span>
        ) : null}
        <span
          className={cn(
            // Its going out of sight takes a moment, so a Tab from the list still finds it: the row
            // loses its highlight as the focus leaves the search.
            "flex shrink-0 transition-[opacity,visibility] duration-150 ease-out-strong",
            // Out of the Tab order but on the row in hand: a Tab from the list reaches one star, not
            // every row's.
            !props.isFavorite &&
              "invisible opacity-0 focus-within:visible focus-within:opacity-100 group-hover:visible group-hover:opacity-100 group-data-highlighted:visible pointer-coarse:visible pointer-coarse:opacity-100",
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
                  aria-label={props.isFavorite ? `Remove the star from ${name}` : `Star ${name}`}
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
      </span>
      <span className="flex size-4 shrink-0 items-center justify-center pointer-coarse:empty:hidden">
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
