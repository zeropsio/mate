import { Button } from "../ui/button";
import { type ContextWindowSnapshot, formatContextWindowTokens } from "~/lib/contextWindow";
import { Popover, PopoverClose, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { formatContextWindowCompactionMessage } from "./ContextWindowMeter.logic";
import { ArchiveIcon, Minimize2Icon } from "lucide-react";
import { useId } from "react";
import { Meter } from "~/components/ui/meter";
import { Separator } from "~/components/ui/separator";
import { cn } from "~/lib/utils";
import { Text } from "~/components/ui/text";

function formatPercentage(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) {
    return null;
  }
  if (value < 10) {
    return `${value.toFixed(1).replace(/\.0$/, "")}%`;
  }
  return `${Math.round(value)}%`;
}

export function ContextWindowMeter(props: {
  usage: ContextWindowSnapshot | null;
  autoCompactSetting?: string | null;
  /** A narrow composer: the pie alone, its words in its popover. */
  compact?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  modelDisplayName?: string | null;
  onCompact?: (() => void) | undefined;
  onStartFresh?: (() => void) | undefined;
  compactDisabled?: boolean | undefined;
  compactDisabledReason?: string | null | undefined;
}) {
  const {
    usage,
    modelDisplayName,
    onCompact,
    onStartFresh,
    compactDisabled,
    compactDisabledReason,
  } = props;
  const archiveDescriptionId = useId();
  const usedPercentage = formatPercentage(usage?.usedPercentage ?? null);
  const usedTokens = usage === null ? null : formatContextWindowTokens(usage.usedTokens);
  const used = usedPercentage ?? usedTokens;
  // Beside Send a pie alone read as progress or a warning (run 2): it says what it measures.
  const label = props.compact === true ? null : used === null ? "Context" : `Context ${used}`;
  const normalizedPercentage = Math.max(0, Math.min(100, usage?.usedPercentage ?? 0));
  // A pie, never a ring: a ring's growing arc reads as a spinner beside Send.
  // The share used is a wedge drawn as one wide stroke on a half-radius circle.
  const radius = 9.25;
  const wedgeRadius = radius / 2;
  const wedgeCircumference = 2 * Math.PI * wedgeRadius;
  const wedgeLength = wedgeCircumference * (normalizedPercentage / 100);
  const totalProcessedTokens = usage?.totalProcessedTokens ?? null;
  const showTotalProcessed = totalProcessedTokens !== null && totalProcessedTokens > 0;
  // Past 90% the pie and its popover's Meter turn to danger together, in the Meter's own inks.
  const isOverloaded = normalizedPercentage > 90;

  return (
    <Popover defaultOpen={props.defaultOpen ?? false}>
      <PopoverTrigger
        openOnHover
        delay={150}
        closeDelay={onCompact || onStartFresh ? 150 : 0}
        render={
          <Button
            size={label === null ? "icon-sm" : "sm"}
            variant="ghost"
            className={label === null ? "size-7" : undefined}
            aria-label={
              usedPercentage
                ? `Context window ${usedPercentage} used`
                : usedTokens === null
                  ? "Context"
                  : `Context window ${usedTokens} tokens used`
            }
          >
            {/* Before the pie: as its number grows it reaches into the room on its left, so the
                pie and Send never move. */}
            {label === null ? null : (
              <Text variant="meta" aria-hidden="true">
                {label}
              </Text>
            )}
            <span className="relative flex size-5 items-center justify-center">
              <svg
                viewBox="0 0 24 24"
                className="-rotate-90 absolute inset-0 size-full transform-gpu mx-0!"
                aria-hidden="true"
              >
                <circle
                  cx="12"
                  cy="12"
                  r={radius}
                  fill="none"
                  className="stroke-muted-foreground/40"
                  strokeWidth="1.5"
                />
                <circle
                  cx="12"
                  cy="12"
                  r={wedgeRadius}
                  fill="none"
                  strokeWidth={radius}
                  strokeDasharray={`${wedgeLength} ${wedgeCircumference}`}
                  className={cn(
                    "transition-[stroke-dasharray,stroke] duration-260 ease-out-strong motion-reduce:transition-none",
                    isOverloaded ? "stroke-status-failed" : "stroke-muted-foreground/70",
                  )}
                />
              </svg>
            </span>
          </Button>
        }
      />
      <PopoverPopup side="top" align="end" padding="none" width="sm">
        <div className="flex flex-col gap-2 p-(--floating-content-inset)">
          <div className="flex items-center justify-between gap-3">
            <Text render={<div />} variant="label">
              Context window
            </Text>
            {usage?.meterWindow != null && usedPercentage ? (
              <div className="text-secondary-label text-caption tabular-nums">
                <span>{usedPercentage}</span>
                <span className="mx-1">·</span>
                <span>
                  {usedTokens}/{formatContextWindowTokens(usage.meterWindow)}
                </span>
              </div>
            ) : usedTokens !== null ? (
              <div className="text-secondary-label text-caption tabular-nums">{usedTokens}</div>
            ) : null}
          </div>
          {usage?.meterWindow != null ? (
            <Meter
              label="Context window usage"
              size="md"
              tone={isOverloaded ? "danger" : "neutral"}
              value={normalizedPercentage / 100}
            />
          ) : null}
          {showTotalProcessed ? (
            <div className="flex items-center justify-between gap-3 text-caption leading-4">
              <span className="text-secondary-label">Total processed</span>
              <span className="font-medium tabular-nums text-secondary-label">
                {formatContextWindowTokens(totalProcessedTokens)}
              </span>
            </div>
          ) : null}
          {usage?.autoCompactWindow != null ? (
            <div className="text-pretty text-secondary-label text-caption">
              <div>
                Auto-compact after {formatContextWindowTokens(usage.meterWindow)}
                {usage.autoCompactWindow !== usage.meterWindow
                  ? ` (configured ${formatContextWindowTokens(usage.autoCompactWindow)})`
                  : null}
                {props.autoCompactSetting ? ` — ${props.autoCompactSetting}` : null}
              </div>
              {usage.maxTokens != null ? (
                <div>Model window {formatContextWindowTokens(usage.maxTokens)}</div>
              ) : null}
            </div>
          ) : usage?.compactsAutomatically ? (
            <div className="mt-1 text-pretty text-secondary-label text-caption font-medium">
              {formatContextWindowCompactionMessage(modelDisplayName, usage.autoCompactThreshold)}
            </div>
          ) : null}
          {onCompact ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                className="mt-1 w-full justify-center"
                disabled={compactDisabled}
                onClick={onCompact}
              >
                <Minimize2Icon aria-hidden="true" />
                Compact context
              </Button>
              {compactDisabled && compactDisabledReason ? (
                <div className="text-pretty text-secondary-label text-caption">
                  {compactDisabledReason}
                </div>
              ) : null}
            </>
          ) : null}
          {onStartFresh ? (
            <>
              <Separator />
              <PopoverClose
                render={<Button size="sm" variant="secondary" className="w-full justify-center" />}
                aria-describedby={archiveDescriptionId}
                onClick={onStartFresh}
              >
                <ArchiveIcon aria-hidden="true" />
                Archive and start fresh
              </PopoverClose>
              <Text render={<p id={archiveDescriptionId} />} variant="description">
                A fresh chat takes its place. Reopen this one from Closed chats in the header.
              </Text>
            </>
          ) : null}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/** Holds the meter's footprint while a thread's activities are still loading. */
export function ContextWindowMeterPlaceholder() {
  return <span aria-hidden="true" className="size-7 shrink-0" />;
}
