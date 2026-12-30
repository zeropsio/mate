"use client";

import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { ChevronDownIcon, ChevronsRightIcon, GlobeIcon } from "lucide-react";
import { useState, type CSSProperties, type KeyboardEvent } from "react";

import { Swap } from "~/components/Swap";
import { cn } from "~/lib/utils";

import { Meter } from "./meter";
import { SLIDE_CONFIRM_KEYS, slideConfirmNext } from "./slide-confirm.logic";
import { Spinner } from "./spinner";
import { useForwardOnly } from "./useForwardOnly";

/** The dots between the words and the globe: brighter toward it, a swell running along them. */
const DOTS = Array.from({ length: 7 }, (_, index) => index);

/** What it started, said in the room it was slid in. */
export interface SlideGoRun {
  /** What it does now: "Building". */
  readonly words: string;
  /** At its end: how long it has run. */
  readonly beside?: string | undefined;
  /** How far it is, 0 to 1: the thin line under its words, its bare track while nothing says. */
  readonly at?: number | undefined;
  /** The steps the line counts: it is cut into as many. */
  readonly parts?: number | undefined;
  /** Its steps, shown or folded by a press on it. */
  readonly steps?: { readonly open: boolean; readonly onOpen: (open: boolean) => void } | undefined;
}

/**
 * What it started, in the slide's own box until it ends: a faint ground with no edge in the dark
 * track's place, its words in the middle and the thin line along its foot, so it is read and never
 * slid again. `slid`: the dark track it was slid on, its handle at the globe, fades from over it.
 */
function SlideRun({
  run: { words, beside, at, parts, steps },
  slid,
}: {
  readonly run: SlideGoRun;
  readonly slid: boolean;
}) {
  const far = useForwardOnly(at ?? 0, "slide-go");
  const says = (
    <>
      {!slid ? null : (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-card bg-slide opacity-0 transition-opacity duration-260 ease-out-strong motion-reduce:hidden starting:opacity-100"
        >
          <span className="absolute inset-y-1.5 end-1.5 w-16 rounded-control bg-slide-handle" />
        </span>
      )}
      <Spinner aria-hidden="true" size="sm" tone="muted" />
      <span className="flex min-w-0 flex-1 text-start font-medium" role="status">
        <Swap className="flex min-w-0" value={words}>
          <span className="block truncate">{words}</span>
        </Swap>
      </span>
      {beside === undefined ? null : (
        <span className="shrink-0 text-line text-muted-foreground tabular-nums">{beside}</span>
      )}
      {steps === undefined ? null : (
        <ChevronDownIcon
          aria-hidden="true"
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out-strong motion-reduce:transition-none",
            !steps.open && "rotate-180",
          )}
        />
      )}
      <span className="absolute inset-x-0 bottom-0">
        <Meter
          label={at === undefined ? undefined : words}
          parts={parts}
          size="xs"
          tone="primary"
          value={far}
        />
      </span>
    </>
  );
  const room =
    "relative flex h-13 w-full min-w-0 items-center gap-2 overflow-hidden rounded-card bg-foreground/4 px-4 text-body text-foreground phone:text-prose";
  return steps === undefined ? (
    <div className={room} data-slot="slide-go">
      {says}
    </div>
  ) : (
    <button
      aria-expanded={steps.open}
      className={cn(
        room,
        "cursor-pointer outline-none transition-colors duration-150 hover:bg-foreground/6 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
      )}
      data-slot="slide-go"
      onClick={() => steps.onOpen(!steps.open)}
      type="button"
    >
      {says}
    </button>
  );
}

/**
 * A one-way press made by sliding, for the one act that reaches everyone (a release to production):
 * a dark round track with its words inside, its white handle dragged to the globe at its end. Let
 * go of short of the end, the handle returns; at the end it acts at once (`onGo`). Not a deletion's
 * confirmation, which waits for another press and can be undone: that is a `SlideConfirm`.
 *
 * The handle is a focusable slider named by `label`: an arrow moves it a quarter, End, Enter and
 * Space act at once. A press on the track moves nothing. `held` stands it still and dimmed, its
 * reason the caller's to say: with `onHeld` the handle still takes a press, a drag or a key, and
 * calls it, so a held slide is never a dead one. `reading` turns a spinner in the globe's seat
 * while what it acts on is still read, never a line under it. Once the act is on its way `run`
 * takes its room, as tall: nothing under or over it moves until it ends.
 */
export function SlideGo({
  run,
  confirmation,
  onGo,
  ...track
}: {
  /** A change to what the person confirms ends a slide in progress. */
  readonly confirmation?: string | undefined;
  /** What it does, as a screen reader hears it. */
  readonly label: string;
  /** The words on the track. */
  readonly words: string;
  /** Set while the act is on its way: it is said in the slide's room, with no track or handle. */
  readonly run?: SlideGoRun | undefined;
  readonly held?: boolean;
  /** What is still read before it can go, for a screen reader: a spinner turns in the globe's seat. */
  readonly reading?: string | undefined;
  readonly onGo: () => void;
  /** Held, a press, a drag or a key on the handle: the caller says why it does not go. */
  readonly onHeld?: (() => void) | undefined;
}) {
  const [slid, setSlid] = useState(false);
  if (run !== undefined) return <SlideRun run={run} slid={slid} />;
  return (
    <SlideTrack
      {...track}
      key={confirmation}
      onGo={() => {
        setSlid(true);
        onGo();
      }}
    />
  );
}

function SlideTrack({
  label,
  words,
  held = false,
  reading,
  onGo,
  onHeld,
}: Parameters<typeof SlideGo>[0]) {
  const [position, setPosition] = useState(0);
  // Its first place is no move: only a handle let go of glides back.
  const [moved, setMoved] = useState(false);
  const go = () => {
    setPosition(0);
    onGo();
  };
  const move = (event: Parameters<typeof slideConfirmNext>[1]) => {
    setMoved(true);
    const next = slideConfirmNext({ position, confirmed: false }, event, held);
    if (next.confirmed) go();
    else setPosition(next.position);
  };
  const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    const acts = event.key === "Enter" || event.key === " ";
    if (!acts && !SLIDE_CONFIRM_KEYS.has(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (held) onHeld?.();
    else move({ type: "key", key: acts ? "End" : event.key });
  };
  return (
    <SliderPrimitive.Root
      aria-disabled={held || undefined}
      // Its edge stands on the root, so the handle's travel is measured on the track it runs in.
      className="group/slide-go rounded-card bg-slide px-1.5 text-slide-foreground data-held:opacity-48"
      data-held={held || undefined}
      data-slot="slide-go"
      // Held with someone to say why, it stays pressable; its value stands at the start.
      disabled={held && onHeld === undefined}
      max={100}
      min={0}
      onValueChange={(next, details) => {
        if (details.reason === "drag") move({ type: "drag", to: next / 100 });
        // A screen reader's increment arrives as the input's own change: it moves as an arrow does.
        if (details.reason === "input-change" && next !== position * 100) {
          if (held) onHeld?.();
          else move({ type: "key", key: next > position * 100 ? "ArrowRight" : "ArrowLeft" });
        }
      }}
      onValueCommitted={(_, details) => {
        if (details.reason === "drag") move({ type: "release" });
      }}
      step={0.1}
      thumbAlignment="edge"
      value={position * 100}
    >
      <SliderPrimitive.Control
        // Only the handle is dragged: the track takes no touch or pointer of its own, so a drag
        // begun on it (a phone's swipe past the globe) moves nothing and sends nothing.
        className="pointer-events-none block h-13 w-full touch-none select-none"
      >
        <SliderPrimitive.Track className="relative h-full w-full">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center gap-3 ps-19 pe-10"
            style={{ opacity: 1 - position * 1.4 }}
          >
            <span className="text-body whitespace-nowrap">{words}</span>
            {/* As many as the words leave room for: a row past the first is out of sight. */}
            <span className="flex h-3 min-w-0 flex-1 flex-wrap items-center justify-evenly gap-x-2 gap-y-3 overflow-hidden py-1">
              {DOTS.map((dot) => (
                <span
                  className="size-1 shrink-0 rounded-full bg-current opacity-(--dot-rest) group-data-held/slide-go:animate-none motion-safe:animate-slide-dot"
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
          <span className="pointer-events-none absolute inset-y-0 end-3 grid place-items-center [&_svg]:size-4.5">
            {reading === undefined ? (
              <GlobeIcon aria-hidden="true" />
            ) : (
              <Spinner aria-label={reading} />
            )}
          </span>
          <SliderPrimitive.Thumb
            aria-label={label}
            className={cn(
              moved && "transition-[inset-inline-start] duration-260 ease-out-strong",
              "pointer-events-auto flex h-10 w-16 cursor-grab items-center justify-center rounded-control bg-slide-handle text-slide shadow-sm outline-none group-data-held/slide-go:cursor-not-allowed group-data-dragging/slide-go:cursor-grabbing group-data-dragging/slide-go:transition-none! has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-popover motion-reduce:transition-none!",
            )}
            data-slot="slide-go-handle"
            getAriaValueText={() => "Not yet"}
            onKeyDownCapture={onKeyDownCapture}
            onPointerDown={held ? onHeld : undefined}
          >
            <ChevronsRightIcon aria-hidden="true" className="size-5" />
          </SliderPrimitive.Thumb>
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}
