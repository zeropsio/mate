/**
 * Somebody's pointer on the canvas: an arrow in their tint with their chip under it (a writer's
 * face and name, a person's photo and name). It stands in the world's coordinates, so a pan or a
 * zoom moves it with the screens and re-renders nothing. It moves only when its owner moves: a
 * glide to a new place, or a walk over a change as the frame draws it; it never moves by itself.
 */
import {
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";

import { plateSizeNow, type PlatePlace } from "./placePlates";
import { chase, walkCurve, type Motion, type WalkPoint } from "./walkPath";

/** How long a glide to a new place takes. */
const GLIDE_MS = 300;

export interface PointerMotion {
  /** Stands at a point at once. */
  readonly set: (x: number, y: number) => void;
  /** Eases to a point; at once with less motion. */
  readonly glide: (x: number, y: number, ms?: number) => void;
  /** Travels a path from where it stands; `origin` is read each frame (the screen it walks on). */
  readonly walk: (path: ReadonlyArray<WalkPoint>, origin: () => { x: number; y: number }) => void;
  /** Where it stands now, in the world, or null before it was placed. */
  readonly at: () => { x: number; y: number } | null;
  /** Whether it travels a walk now: a walk is interrupted only by a newer one. */
  readonly walking: () => boolean;
}

/** A glide settles in about its time: a critically damped spring is there in some 4.5 / stiffness. */
const GLIDE_SETTLE = 4500;
/** The fastest a pointer travels, in the stage's pixels a second. */
const SPEED_PX = 2400;

export function Pointer({
  colour,
  hue,
  glideMs = GLIDE_MS,
  children,
  label,
  spot,
  onPlateSize,
  bare = false,
  ref,
}: {
  /** Its chip alone, no arrow: one who stands on no page points at nothing. */
  readonly bare?: boolean;
  /** A Mate's colour (`var(--zerops-mate-tint-*)`); absent for a person, who wears their hue. */
  readonly colour?: string | undefined;
  /** A person's hue: their pointer wears it as their avatar does (`person-to`). */
  readonly hue?: number | undefined;
  /** How long a glide to a new place takes: a person's pointer follows their moves closely. */
  readonly glideMs?: number;
  /** The chip under the arrow: who it is, and the press to follow them. */
  readonly children: ReactNode;
  readonly label: string;
  /**
   * Where its chip stands from the tip, as `placePlates` gives it among every plate on the stage;
   * absent: to the right, below.
   */
  readonly spot?: PlatePlace | undefined;
  /** Its chip's size, in the stage's pixels, each time it changes (its words change). */
  readonly onPlateSize?:
    | ((size: { readonly width: number; readonly height: number }) => void)
    | undefined;
  readonly ref: Ref<PointerMotion>;
}) {
  const root = useRef<HTMLDivElement>(null);
  const pulse = useRef<HTMLSpanElement>(null);
  const chip = useRef<HTMLDivElement>(null);
  const sized = useRef(onPlateSize);
  useEffect(() => {
    sized.current = onPlateSize;
  }, [onPlateSize]);
  const position = useRef<{ x: number; y: number } | null>(null);
  const frame = useRef(0);
  const walkingNow = useRef(false);
  // The chip stands where it was placed for where the pointer is going: it never moves on its own.
  const shiftX = Math.round(spot?.shift.x ?? 0);
  const shiftY = Math.round(spot?.shift.y ?? 0);
  // Its size is said once per change, never measured per move: the plates are placed from it. A
  // chip easing to new words says, once at the easing's start, the size it grows to (narrowing,
  // nothing), and once at its end the size it ends at; never each frame it eases.
  useEffect(() => {
    const element = chip.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    let easing = false;
    const say = () => {
      const running = element
        .getAnimations({ subtree: true })
        .filter(
          (one) => one.playState === "running" && one.effect?.getTiming().iterations !== Infinity,
        );
      if (running.length > 0 && easing) return;
      const easings = running.flatMap((one) => {
        const part = one.effect instanceof KeyframeEffect ? one.effect.target : null;
        const to = one.effect instanceof KeyframeEffect ? one.effect.getKeyframes().at(-1) : null;
        return part instanceof HTMLElement && typeof to?.width === "string"
          ? [{ now: part.offsetWidth, to: Number.parseFloat(to.width) }]
          : [];
      });
      if (running.length > 0) {
        easing = true;
        void Promise.allSettled(running.map((one) => one.finished)).then(() => {
          easing = false;
          say();
        });
      }
      const size = plateSizeNow(
        { width: element.offsetWidth, height: element.offsetHeight },
        easings,
      );
      if (size !== null) sized.current?.(size);
    };
    const observer = new ResizeObserver(say);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useImperativeHandle(ref, () => {
    const draw = (x: number, y: number) => {
      position.current = { x, y };
      const element = root.current;
      if (!element) return;
      element.style.translate = `calc(var(--vx) * 1px + ${x}px * var(--vz)) calc(var(--vy) * 1px + ${y}px * var(--vz))`;
      element.style.visibility = "visible";
    };
    const ring = () => {
      if (prefersReducedMotion()) return;
      pulse.current?.animate(
        [
          { opacity: 0.6, scale: "0.4" },
          { opacity: 0, scale: "1.6" },
        ],
        { duration: 220, easing: "ease-out" },
      );
    };
    // One motion for every move: the pointer chases where it should be now, a walk's moving
    // target or a glide's still one, from the place and speed it has, until it stands there.
    const motion: Motion = { x: 0, y: 0, vx: 0, vy: 0 };
    let goal: {
      readonly at: (now: number) => { x: number; y: number };
      readonly until: number;
      /** Null: it is where `at` says, a walk played back; else it chases it. */
      readonly stiffness: number | null;
      readonly pulses: Array<number>;
      readonly start: number;
    } | null = null;
    let last = 0;
    /** The fastest it goes, in the stage's pixels a second, whatever the zoom. */
    const limit = () => {
      const zoom = Number.parseFloat(
        root.current ? getComputedStyle(root.current).getPropertyValue("--vz") : "",
      );
      return SPEED_PX / (zoom > 0 ? zoom : 1);
    };
    let fastest = SPEED_PX;
    const stop = () => {
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = 0;
      goal = null;
      walkingNow.current = false;
    };
    const tick = (now: number) => {
      frame.current = 0;
      const aim = goal;
      if (!aim) return;
      const target = aim.at(now);
      const seconds = Math.max(0, (now - last) / 1000);
      if (aim.stiffness === null) {
        // Played back: its speed is kept, so a glide that takes over goes on from it.
        if (seconds > 0) {
          motion.vx = (target.x - motion.x) / seconds;
          motion.vy = (target.y - motion.y) / seconds;
        }
        motion.x = target.x;
        motion.y = target.y;
      } else chase(motion, target, aim.stiffness, seconds, fastest);
      last = now;
      draw(motion.x, motion.y);
      while (aim.pulses.length > 0 && aim.pulses[0]! <= now - aim.start) {
        aim.pulses.shift();
        ring();
      }
      const near =
        Math.hypot(target.x - motion.x, target.y - motion.y) < 0.3 &&
        Math.hypot(motion.vx, motion.vy) < 3;
      if (now >= aim.until && near) {
        draw(target.x, target.y);
        motion.vx = 0;
        motion.vy = 0;
        goal = null;
        walkingNow.current = false;
        return;
      }
      frame.current = requestAnimationFrame(tick);
    };
    const go = (next: NonNullable<typeof goal>) => {
      const here = position.current;
      if (here) {
        motion.x = here.x;
        motion.y = here.y;
      }
      goal = next;
      fastest = limit();
      if (!frame.current) {
        last = performance.now();
        frame.current = requestAnimationFrame(tick);
      }
    };
    return {
      at: () => position.current,
      walking: () => walkingNow.current,
      set: (x, y) => {
        stop();
        motion.vx = 0;
        motion.vy = 0;
        draw(x, y);
      },
      glide: (x, y, ms = glideMs) => {
        if (!position.current || prefersReducedMotion()) {
          stop();
          draw(x, y);
          return;
        }
        walkingNow.current = false;
        const start = performance.now();
        go({
          at: () => ({ x, y }),
          until: start,
          stiffness: GLIDE_SETTLE / ms,
          pulses: [],
          start,
        });
      },
      walk: (path, origin) => {
        const end = path.at(-1);
        if (!end) return;
        const o = origin();
        const here = position.current ?? { x: o.x + path[0]!.x, y: o.y + path[0]!.y };
        if (!position.current) draw(here.x, here.y);
        // The path is the screen's; where it started from is too, so a screen moved meanwhile
        // carries the whole walk. It plays the walk back, at each step as the frame draws it in.
        const curve = walkCurve(path, { x: here.x - o.x, y: here.y - o.y });
        const start = performance.now();
        walkingNow.current = true;
        go({
          at: (now) => {
            const shift = origin();
            const point = curve(now - start);
            return { x: shift.x + point.x, y: shift.y + point.y };
          },
          until: start + end.t,
          stiffness: null,
          pulses: path.filter((point) => point.pulse).map((point) => point.t),
          start,
        });
      },
    };
  }, [glideMs]);

  return (
    <div
      aria-label={label}
      className="pointer-events-none invisible absolute top-0 left-0 transition-opacity duration-150 ease-out-strong data-away:opacity-0 motion-reduce:transition-none"
      // Out of sight (cut by the stage's edge, or under a bar): neither its arrow nor its plate is
      // drawn, and it takes no keys; it comes back once it is in sight.
      data-away={spot?.away === true || undefined}
      inert={spot?.away === true}
      ref={root}
      role="group"
      style={hue === undefined ? undefined : ({ "--person-hue": hue } as CSSProperties)}
    >
      <span
        ref={pulse}
        className={cn(
          "absolute -top-2 -left-2 size-4 rounded-full border-2 opacity-0",
          colour === undefined && "border-person-to",
        )}
        style={colour === undefined ? undefined : { borderColor: colour }}
      />
      <svg
        aria-hidden
        className={cn("absolute top-0 left-0 drop-shadow-xs", bare && "hidden")}
        height="18"
        viewBox="0 0 16 18"
        width="16"
      >
        <path
          d="M1 1 L1 14.5 L4.6 11.2 L7.3 16.8 L9.8 15.6 L7.2 10.2 L12.2 10.2 Z"
          className={cn("stroke-stage-foreground", colour === undefined && "fill-person-to")}
          fill={colour}
          strokeLinejoin="round"
          strokeWidth="1"
        />
      </svg>
      {/* Lower right of the tip, clear of the line it writes; turned left, or above the tip, where
          it would leave its page or the stage. */}
      <div
        className="absolute top-5 left-3.5 data-[side=left]:right-1.5 data-[side=left]:left-auto data-above:top-auto data-above:bottom-1"
        data-above={spot?.above || undefined}
        data-side={spot?.side ?? "right"}
        ref={chip}
        style={
          shiftX === 0 && shiftY === 0
            ? undefined
            : { translate: `${String(shiftX)}px ${String(shiftY)}px` }
        }
      >
        {children}
      </div>
    </div>
  );
}
