import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { compactionStart } from "@t3tools/shared/contextCompaction";
import { ArchiveIcon, Minimize2Icon, Settings2Icon } from "lucide-react";
import { memo, useMemo, useState } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { type ContextWindowSnapshot, formatContextWindowTokens } from "~/lib/contextWindow";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Dot } from "../ui/dot";
import { Fact, Facts } from "../ui/facts";
import { Meter } from "../ui/meter";
import { Popover, PopoverClose, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Separator } from "../ui/separator";
import { Sheet, SheetClose, SheetPanel, SheetPopup, SheetTrigger } from "../ui/sheet";
import { Text } from "../ui/text";
import {
  formatContextWindowCompactionMessage,
  resumeCompactionHint,
  type ResumeCompactionInput,
} from "./ContextWindowMeter.logic";

const TOKEN_VALUE = "block text-right tabular-nums";
const focusOnKeyboardOpen = (openType: string) => openType === "keyboard";

function formatPercentage(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) {
    return null;
  }
  if (value < 10) {
    return `${value.toFixed(1).replace(/\.0$/, "")}%`;
  }
  return `${Math.round(value)}%`;
}

export interface ResumeCompactionHint {
  readonly mateName: string;
  readonly usedTokens: number;
  readonly showDot: boolean;
  readonly onOpened: () => void;
}

/** The share, in the room of the widest one: "9.9%" turning "10%" moves nothing beside it. */
function MeterShare({ children }: { readonly children: string }) {
  return (
    <span aria-hidden="true" className="min-w-[4.5ch] text-end tabular-nums @max-sm:hidden">
      <Text variant="meta">{children}</Text>
    </span>
  );
}

/** Held by the conversation view across thread switches and changes of composer layout. */
export function useResumeCompactionHint(input: ResumeCompactionInput): ResumeCompactionHint | null {
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  return useMemo(() => {
    const hint = resumeCompactionHint(input, seen);
    return (
      hint && {
        mateName: hint.mateName,
        usedTokens: hint.usedTokens,
        showDot: hint.showDot,
        onOpened: () => setSeen(hint.opened),
      }
    );
  }, [input, seen]);
}

interface ContextWindowMeterProps {
  usage: ContextWindowSnapshot;
  /** Where the compaction window is set, when no screen of the app sets it. */
  autoCompactSetting?: string | null;
  /** Opens the setting that holds the compaction window. */
  onOpenAutoCompactSetting?: (() => void) | null;
  /** Mate compacts this conversation between turns from three quarters of the point. */
  compactsBetweenTurns?: boolean;
  /** A narrow composer keeps the pie and its mark, with the words inside. */
  compact?: boolean;
  modelDisplayName?: string | null;
  compaction: {
    readonly hint: ResumeCompactionHint | null;
    readonly onCompact: () => void;
    readonly unavailable: string | null;
  } | null;
  onStartFresh?: (() => void) | undefined;
  defaultOpen?: boolean;
}

export const ContextWindowMeter = memo(function ContextWindowMeter(props: ContextWindowMeterProps) {
  const { usage, compaction, onStartFresh } = props;
  const hint = compaction?.hint;
  const onOpenChange = (open: boolean) => {
    if (open) hint?.onOpened();
  };
  const touch = useMediaQuery({ pointer: "coarse" });
  const Close = touch ? SheetClose : PopoverClose;
  const actionSize = touch ? "md" : "sm";
  const used = formatContextWindowTokens(usage.usedTokens);
  const percentage = formatPercentage(usage.usedPercentage);
  const processed =
    usage.totalProcessedTokens != null && usage.totalProcessedTokens > 0
      ? formatContextWindowTokens(usage.totalProcessedTokens)
      : null;
  const label = `Context window ${percentage ?? `${used} tokens`} used`;
  const share = Math.max(0, Math.min(1, (usage.usedPercentage ?? 0) / 100));
  const isOverloaded = share > 0.9;

  // A pie, never a ring: a ring's growing arc reads as a spinner beside Send.
  const radius = 9.25;
  const wedgeRadius = radius / 2;
  const wedgeCircumference = 2 * Math.PI * wedgeRadius;
  const trigger = (
    <Button
      size={props.compact ? "icon-md" : "sm"}
      variant="ghost"
      aria-label={hint?.showDot ? `${label}. Suggestion to summarise this conversation` : label}
    >
      {/* The share alone beside the pie; its name is the aria-label. Let the number grow to the left
          so the pie and Send stay put. */}
      {props.compact ? null : <MeterShare>{percentage ?? used}</MeterShare>}
      <span className="relative size-5" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="absolute inset-0 size-full -rotate-90">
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
            strokeDasharray={`${wedgeCircumference * share} ${wedgeCircumference}`}
            className={cn(
              "transition-[stroke-dasharray,stroke] duration-260 ease-out-strong motion-reduce:transition-none",
              isOverloaded ? "stroke-status-failed" : "stroke-muted-foreground/70",
            )}
          />
        </svg>
        {hint?.showDot ? <Dot corner="top-end" tone="info" /> : null}
      </span>
    </Button>
  );

  // Summarise is the usual compact action, brought up to the suggestion while it stands.
  const compact = compaction ? (
    <div className="flex flex-col gap-1.5">
      <Close
        aria-description={compaction.unavailable ?? undefined}
        disabled={compaction.unavailable !== null}
        onClick={compaction.onCompact}
        render={<Button size={actionSize} variant="secondary" />}
      >
        <Minimize2Icon aria-hidden="true" />
        {hint ? "Summarise" : "Compact context"}
      </Close>
      {compaction.unavailable ? <Text variant="note">{compaction.unavailable}</Text> : null}
    </div>
  ) : null;

  const content = (
    <div className="flex min-w-0 flex-col gap-3">
      {hint ? (
        <>
          <div className="flex flex-col gap-0.5 wrap-anywhere">
            {/* The pie's dot again, beside what it meant: opening clears the pie's, never this one. */}
            <span className="flex items-center gap-1.5">
              <Dot tone="info" />
              <Text variant="heading">Summarise before going on?</Text>
            </span>
            <Text variant="remark">
              After the break, {hint.mateName} reads all{" "}
              {formatContextWindowTokens(hint.usedTokens)} tokens again at full price. A summary
              costs less from here on but may drop details.
            </Text>
          </div>
          {compact}
          <Separator />
        </>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <Text variant="heading">Context used</Text>
          <Text variant="meta">
            {used}
            {usage.meterWindow !== null
              ? ` of ${formatContextWindowTokens(usage.meterWindow)}`
              : null}{" "}
            tokens
          </Text>
        </div>
        {percentage ? (
          <div className="flex items-center gap-2">
            <Meter
              label="Context window usage"
              size="md"
              tone={isOverloaded ? "danger" : "neutral"}
              value={share}
            />
            <Text variant="meta">{percentage}</Text>
          </div>
        ) : null}
      </div>
      {processed !== null || usage.autoCompactWindow != null ? (
        <Facts>
          {processed !== null ? (
            <Fact label="Total processed">
              <span className={TOKEN_VALUE}>{processed}</span>
            </Fact>
          ) : null}
          {usage.autoCompactWindow != null ? (
            <>
              <Fact label="Auto-compact window">
                <span className={TOKEN_VALUE}>
                  {formatContextWindowTokens(usage.meterWindow)}
                  {usage.autoCompactWindow !== usage.meterWindow
                    ? ` (configured ${formatContextWindowTokens(usage.autoCompactWindow)})`
                    : null}
                </span>
              </Fact>
              {usage.autoCompactThreshold != null ? (
                <>
                  {props.compactsBetweenTurns ? (
                    <Fact label="Mate compacts from">
                      <span className={TOKEN_VALUE}>
                        {formatContextWindowTokens(compactionStart(usage.autoCompactThreshold))}
                      </span>
                    </Fact>
                  ) : null}
                  <Fact label="Claude compacts at">
                    <span className={TOKEN_VALUE}>
                      {formatContextWindowTokens(usage.autoCompactThreshold)}
                    </span>
                  </Fact>
                </>
              ) : null}
              {usage.maxTokens != null ? (
                <Fact label="Model window">
                  <span className={TOKEN_VALUE}>{formatContextWindowTokens(usage.maxTokens)}</span>
                </Fact>
              ) : null}
            </>
          ) : null}
        </Facts>
      ) : null}
      {usage.autoCompactWindow != null ? (
        props.onOpenAutoCompactSetting ? (
          <Close
            onClick={props.onOpenAutoCompactSetting}
            render={<Button size={actionSize} variant="ghost-muted" />}
          >
            <Settings2Icon aria-hidden="true" />
            Change when it compacts
          </Close>
        ) : props.autoCompactSetting ? (
          <Text variant="note">Set in {props.autoCompactSetting}</Text>
        ) : null
      ) : usage.compactsAutomatically ? (
        <Text variant="note">
          {formatContextWindowCompactionMessage(props.modelDisplayName, usage.autoCompactThreshold)}
        </Text>
      ) : null}
      {!hint && compact}
      {onStartFresh ? (
        <Close
          data-zerops-start-fresh
          onClick={onStartFresh}
          render={<Button size={actionSize} variant="ghost-muted" />}
        >
          <ArchiveIcon aria-hidden="true" />
          {MATE_BAR_WORDS.startFresh}
        </Close>
      ) : null}
    </div>
  );

  return touch ? (
    <Sheet defaultOpen={props.defaultOpen} onOpenChange={onOpenChange}>
      <SheetTrigger render={trigger} />
      <SheetPopup
        aria-label="Context window"
        data-composer-drawer-layer="true"
        initialFocus={focusOnKeyboardOpen}
        side="bottom"
        grab
        showCloseButton={false}
      >
        <SheetPanel>{content}</SheetPanel>
      </SheetPopup>
    </Sheet>
  ) : (
    <Popover defaultOpen={props.defaultOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger openOnHover delay={150} closeDelay={150} render={trigger} />
      <PopoverPopup
        aria-label="Context window"
        initialFocus={focusOnKeyboardOpen}
        side="top"
        align="end"
        width="md"
      >
        {content}
      </PopoverPopup>
    </Popover>
  );
});

/** Holds the meter's footprint while a thread's activities are still loading. */
export function ContextWindowMeterPlaceholder({ compact }: { readonly compact: boolean }) {
  return (
    // The meter's own box, unseen: narrower, what stands beside it moved as the meter came.
    <span aria-hidden="true" className="invisible flex shrink-0">
      <Button size={compact ? "icon-md" : "sm"} tabIndex={-1} variant="ghost">
        {compact ? null : <MeterShare>0%</MeterShare>}
        <span className="size-5" />
      </Button>
    </span>
  );
}
