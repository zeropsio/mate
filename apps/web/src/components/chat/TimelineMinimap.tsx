import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useCallback, useMemo, useRef, useState, type MouseEvent } from "react";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Popover, PopoverPopup } from "../ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  TIMELINE_MINIMAP_MIN_ITEMS,
  resolveTimelineMinimapHeightStyle,
  resolveTimelineMinimapIndexFromPointer,
  resolveTimelineMinimapInteractiveWidth,
  resolveTimelineMinimapTopPercent,
} from "./MessagesTimeline.logic";
import { resolveTimelineMinimapPreview, type TimelineMinimapItem } from "./timelineMinimapItems";
import { Text } from "~/components/ui/text";

function timelineMinimapEventTargetsPreview(target: EventTarget): boolean {
  return target instanceof Element && target.closest("[data-minimap-preview]") !== null;
}

const MINIMAP_TONE_CLASS: Record<TimelineMinimapItem["tone"], string | null> = {
  quiet: null,
  produced: "bg-status-ok data-[in-view=true]:bg-status-ok",
  failed: "bg-status-failed data-[in-view=true]:bg-status-failed",
  paused: "bg-status-attention data-[in-view=true]:bg-status-attention",
};

export function TimelineMinimap({
  hasPersistentGutter,
  hitStripWidth,
  currentIndex,
  items,
  stripMap,
  onWheel,
  onSelect,
}: {
  hasPersistentGutter: boolean;
  hitStripWidth: number;
  currentIndex: number | null;
  items: ReadonlyArray<TimelineMinimapItem>;
  stripMap: Map<string, HTMLSpanElement>;
  /** A wheel over the strip: it lies over the list, never inside it, so the list scrolls by hand. */
  onWheel: (event: WheelEvent) => void;
  onSelect: (item: TimelineMinimapItem) => void;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const railRef = useRef<HTMLButtonElement>(null);
  // Not passive: the page must not take a wheel the list takes.
  const wheelTargetRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      node.addEventListener("wheel", onWheel, { passive: false });
      return () => node.removeEventListener("wheel", onWheel);
    },
    [onWheel],
  );

  const resolvedActiveIndex =
    activeIndex !== null && activeIndex < items.length ? activeIndex : null;
  const activeItem = useMemo(
    () =>
      resolveTimelineMinimapPreview(
        resolvedActiveIndex === null ? null : (items[resolvedActiveIndex] ?? null),
      ),
    [items, resolvedActiveIndex],
  );
  // The preview keeps the last message it showed while it eases out.
  const [shownItem, setShownItem] = useState<TimelineMinimapItem | null>(null);
  if (activeItem !== null && activeItem.id !== shownItem?.id) setShownItem(activeItem);
  const previewItem = activeItem ?? shownItem;
  // The preview stands beside its mark on the rail, at the rail's own edge so it holds still
  // while the mark under the pointer widens.
  const previewAnchor = useMemo(() => {
    const id = previewItem?.id;
    if (id === undefined) return null;
    return {
      getBoundingClientRect: () => {
        const strip = stripMap.get(id)?.getBoundingClientRect();
        const rail = railRef.current?.getBoundingClientRect();
        return DOMRect.fromRect({
          x: rail?.left ?? strip?.left ?? 0,
          y: strip?.top ?? 0,
          height: strip?.height ?? 0,
        });
      },
    };
  }, [previewItem?.id, stripMap]);
  const resolvedCurrentIndex =
    currentIndex !== null && currentIndex >= 0 && currentIndex < items.length ? currentIndex : null;
  const previousItem =
    resolvedCurrentIndex === null ? null : (items[resolvedCurrentIndex - 1] ?? null);
  const nextItem = resolvedCurrentIndex === null ? null : (items[resolvedCurrentIndex + 1] ?? null);

  const resolveActiveIndexFromPointer = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      return resolveTimelineMinimapIndexFromPointer({
        itemCount: items.length,
        railTop: rect.top,
        railHeight: rect.height,
        pointerY: event.clientY,
      });
    },
    [items.length],
  );

  const updateActiveIndexFromPointer = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const nextIndex = resolveActiveIndexFromPointer(event);
      setActiveIndex(nextIndex);
    },
    [resolveActiveIndexFromPointer],
  );

  const moveActiveIndex = useCallback(
    (delta: number) => {
      setActiveIndex((current) => {
        const base = current ?? 0;
        return Math.max(0, Math.min(items.length - 1, base + delta));
      });
    },
    [items.length],
  );

  if (items.length < TIMELINE_MINIMAP_MIN_ITEMS) {
    return null;
  }

  return (
    <div
      className={cn(
        "group/minimap pointer-events-none absolute inset-y-0 left-0 z-40 hidden w-18 [@media(pointer:fine)]:block",
        hasPersistentGutter
          ? "opacity-100"
          : "opacity-0 transition-opacity duration-150 hover:opacity-100 focus-within:opacity-100",
      )}
      data-testid="timeline-minimap"
      data-persistent-gutter={hasPersistentGutter ? "true" : "false"}
      ref={wheelTargetRef}
    >
      <div className="relative h-full w-full select-none">
        <div
          className={cn(
            "absolute top-1/2 left-3 -translate-y-1/2",
            // The strip is width-capped to the side gutter so it never overlays
            // the centered content column; with no usable gutter it goes inert.
            hitStripWidth > 0 ? "pointer-events-auto" : "pointer-events-none",
          )}
          style={{
            height: resolveTimelineMinimapHeightStyle(items.length),
            width: resolveTimelineMinimapInteractiveWidth(hitStripWidth, activeItem !== null),
          }}
        >
          <TimelineMinimapNavigationButton
            direction="previous"
            disabled={previousItem === null}
            onClick={() => {
              if (previousItem) onSelect(previousItem);
            }}
          />
          <Button
            aria-label={`Jump to message: ${activeItem?.userText ?? "User message"}`}
            className="absolute inset-y-0 left-0 w-full"
            onBlur={(event) => {
              // Pressing into the preview to select its words keeps it.
              if (
                event.relatedTarget instanceof Element &&
                timelineMinimapEventTargetsPreview(event.relatedTarget)
              ) {
                return;
              }
              setActiveIndex(null);
            }}
            onClick={(event) => {
              if (timelineMinimapEventTargetsPreview(event.target)) {
                return;
              }
              // Enter, Space and a screen reader's activation click without a pointer (detail 0):
              // they select the highlighted turn, else the one in view, and keep focus here.
              const withoutPointer = event.detail === 0;
              const nextIndex = withoutPointer
                ? (resolvedActiveIndex ?? resolvedCurrentIndex ?? 0)
                : resolveActiveIndexFromPointer(event);
              const selectedItem = nextIndex === null ? null : (items[nextIndex] ?? null);
              if (selectedItem) {
                onSelect(selectedItem);
              }
              if (!withoutPointer) event.currentTarget.blur();
            }}
            onFocus={() => setActiveIndex((current) => current ?? resolvedCurrentIndex ?? 0)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                moveActiveIndex(1);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                moveActiveIndex(-1);
              } else if (event.key === "Home") {
                event.preventDefault();
                setActiveIndex(0);
              } else if (event.key === "End") {
                event.preventDefault();
                setActiveIndex(items.length - 1);
              }
            }}
            onMouseLeave={() => setActiveIndex(null)}
            ref={railRef}
            onMouseMove={updateActiveIndexFromPointer}
            onMouseDown={(event) => {
              if (timelineMinimapEventTargetsPreview(event.target)) {
                return;
              }
              event.preventDefault();
            }}
            variant="bare"
          >
            <div className="absolute top-0 left-3 h-full w-px bg-border/15" />
            {items.map((item, index) => {
              const top = `${resolveTimelineMinimapTopPercent(index, items.length)}%`;
              const activeDistance =
                resolvedActiveIndex === null ? null : Math.abs(index - resolvedActiveIndex);
              return (
                <span
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute left-0 h-0.5 -translate-y-1/2 rounded-full bg-muted-foreground/35 transition-[width,background-color] duration-150 data-[in-view=true]:bg-foreground/90",
                    activeDistance === 0
                      ? "w-6 bg-muted-foreground/75"
                      : activeDistance === 1
                        ? "w-4"
                        : activeDistance === 2
                          ? "w-2.5"
                          : "w-2",
                    // The turn map: a stretch's outcome in its colour, its
                    // length in the mark's weight, a message sent into a
                    // running turn as a dot.
                    MINIMAP_TONE_CLASS[item.tone],
                    item.weight === 1 ? "h-1" : item.weight === 2 ? "h-1.5" : null,
                    item.aside && activeDistance !== 0 ? "w-1" : null,
                  )}
                  data-in-view="false"
                  data-minimap-strip
                  key={item.id}
                  ref={(node) => {
                    if (node) {
                      stripMap.set(item.id, node);
                    } else {
                      stripMap.delete(item.id);
                    }
                  }}
                  style={{ top }}
                />
              );
            })}
            {/* The message under the pointer, beside the rail: a popover the person can move
                into and select from, which the rail's own leave closes. */}
            <Popover
              open={activeItem !== null}
              onOpenChange={(open, details) => {
                if (
                  !open &&
                  (details.reason === "escape-key" || details.reason === "outside-press")
                ) {
                  setActiveIndex(null);
                }
              }}
            >
              <PopoverPopup
                anchor={previewAnchor}
                data-minimap-preview=""
                finalFocus={false}
                initialFocus={false}
                onMouseMove={(event) => event.stopPropagation()}
                side="right"
                sideOffset={32}
                width="md"
              >
                <span className="flex cursor-text flex-col gap-1 select-text">
                  <Text render={<span />} truncate variant="heading">
                    {previewItem?.userText ?? "User message"}
                  </Text>
                  {(previewItem?.assistantText ?? previewItem?.note) ? (
                    <Text className="line-clamp-3" render={<span />} variant="description">
                      {previewItem?.assistantText ?? previewItem?.note}
                    </Text>
                  ) : null}
                </span>
              </PopoverPopup>
            </Popover>
          </Button>
          <TimelineMinimapNavigationButton
            direction="next"
            disabled={nextItem === null}
            onClick={() => {
              if (nextItem) onSelect(nextItem);
            }}
          />
        </div>
      </div>
    </div>
  );
}

function TimelineMinimapNavigationButton({
  direction,
  disabled,
  onClick,
}: {
  direction: "previous" | "next";
  disabled: boolean;
  onClick: () => void;
}) {
  const previous = direction === "previous";
  const label = previous ? "Previous turn" : "Next turn";
  const Icon = previous ? ChevronUpIcon : ChevronDownIcon;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className={cn(
              "absolute left-1 z-10 inline-flex -translate-x-1/2 opacity-0 pointer-events-auto transition-opacity duration-150 hover:opacity-100 focus-within:opacity-100",
              previous ? "bottom-[calc(100%+2px)]" : "top-[calc(100%+2px)]",
            )}
          />
        }
      >
        <Button
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <Icon className="size-4 text-foreground/90" />
        </Button>
      </TooltipTrigger>
      <TooltipPopup side={previous ? "top" : "bottom"}>{label}</TooltipPopup>
    </Tooltip>
  );
}
