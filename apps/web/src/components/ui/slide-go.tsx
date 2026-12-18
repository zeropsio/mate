"use client";

import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { ChevronsRightIcon, GlobeIcon } from "lucide-react";
import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

import { cn } from "~/lib/utils";

import { SLIDE_CONFIRM_KEYS, slideConfirmNext } from "./slide-confirm.logic";
import { Spinner } from "./spinner";

/** The dots between the words and the globe: brighter toward it, a swell running along them. */
const DOTS = Array.from({ length: 7 }, (_, index) => index);

/**
 * A one-way press made by sliding, for the one act that reaches everyone (a release to production):
 * a dark round track with its words inside, its white handle dragged to the globe at its end. Let
 * go of short of the end, the handle returns; at the end it acts at once (`onGo`). Not a deletion's
 * confirmation, which waits for another press and can be undone: that is a `SlideConfirm`.
 *
 * The handle is a focusable slider named by `label`: an arrow moves it a quarter, End, Enter and
 * Space act at once. A press on the track moves nothing. `held` stands it still and dimmed, its
 * reason the caller's to say; `busyLabel` replaces it once the act is on its way.
 */
export function SlideGo({
  label,
  words,
  busyLabel,
  held = false,
  onGo,
}: {
  /** What it does, as a screen reader hears it. */
  readonly label: string;
  /** The words on the track. */
  readonly words: string;
  /** Set while the act is on its way: the track says it and holds no handle. */
  readonly busyLabel?: string | undefined;
  readonly held?: boolean;
  readonly onGo: () => void;
}) {
  const [position, setPosition] = useState(0);
  const go = () => {
    setPosition(0);
    onGo();
  };
  const move = (event: Parameters<typeof slideConfirmNext>[1]) => {
    const next = slideConfirmNext({ position, confirmed: false }, event, held);
    if (next.confirmed) go();
    else setPosition(next.position);
  };
  if (busyLabel !== undefined)
    return (
      <div
        className="flex h-13 items-center justify-center gap-2.5 rounded-card bg-slide text-body text-slide-foreground"
        data-slot="slide-go"
        role="status"
      >
        <Spinner aria-hidden="true" size="sm" tone="current" />
        {busyLabel}
      </div>
    );
  const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    const acts = event.key === "Enter" || event.key === " ";
    if (!acts && !SLIDE_CONFIRM_KEYS.has(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    move({ type: "key", key: acts ? "End" : event.key });
  };
  // Only the handle is dragged: a press on the track would jump it toward the end.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (
      !(event.target instanceof Element) ||
      event.target.closest('[data-slot="slide-go-handle"]') === null
    )
      event.preventDefault();
  };
  return (
    <SliderPrimitive.Root
      className="group/slide-go data-disabled:opacity-48"
      data-slot="slide-go"
      disabled={held}
      max={100}
      min={0}
      onValueChange={(next, details) => {
        if (details.reason === "drag") move({ type: "drag", to: next / 100 });
        // A screen reader's increment arrives as the input's own change: it moves as an arrow does.
        if (details.reason === "input-change" && next !== position * 100)
          move({ type: "key", key: next > position * 100 ? "ArrowRight" : "ArrowLeft" });
      }}
      onValueCommitted={(_, details) => {
        if (details.reason === "drag") move({ type: "release" });
      }}
      step={0.1}
      thumbAlignment="edge"
      value={position * 100}
    >
      <SliderPrimitive.Control
        className="block h-13 w-full touch-none rounded-card bg-slide px-1.5 text-slide-foreground select-none"
        onPointerDown={onPointerDown}
      >
        <SliderPrimitive.Track className="relative h-full w-full">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center gap-3 ps-19 pe-10"
            style={{ opacity: 1 - position * 1.4 }}
          >
            <span className="text-body whitespace-nowrap">{words}</span>
            <span className="flex min-w-0 flex-1 items-center justify-evenly overflow-hidden py-1">
              {DOTS.map((dot) => (
                <span
                  className="size-1 shrink-0 rounded-full bg-current opacity-(--dot-rest) group-data-disabled/slide-go:animate-none motion-safe:animate-slide-dot"
                  key={dot}
                  style={
                    {
                      "--dot-rest": String(0.25 + (dot / (DOTS.length - 1)) * 0.55),
                      animationDelay: `${String(dot * 90)}ms`,
                    } as CSSProperties
                  }
                />
              ))}
            </span>
          </span>
          <GlobeIcon
            aria-hidden="true"
            className="pointer-events-none absolute end-3 top-1/2 size-4.5 -translate-y-1/2"
          />
          <SliderPrimitive.Thumb
            aria-label={label}
            className={cn(
              "flex h-10 w-16 cursor-grab items-center justify-center rounded-control bg-slide-handle text-slide shadow-sm outline-none transition-[inset-inline-start] duration-260 ease-out-strong group-data-disabled/slide-go:cursor-not-allowed group-data-dragging/slide-go:cursor-grabbing group-data-dragging/slide-go:transition-none has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-popover motion-reduce:transition-none",
            )}
            data-slot="slide-go-handle"
            getAriaValueText={() => "Not yet"}
            onKeyDownCapture={onKeyDownCapture}
          >
            <ChevronsRightIcon aria-hidden="true" className="size-5" />
          </SliderPrimitive.Thumb>
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}
