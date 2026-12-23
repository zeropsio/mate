/**
 * Somebody's pointer on the canvas: an arrow in their tint with their chip under it (a writer's
 * face and name, a person's photo and name). It stands in the world's coordinates, so a pan or a
 * zoom moves it with the screens and re-renders nothing. It moves only when its owner moves: a
 * glide to a new place, or a walk over a change as the frame draws it; it never moves by itself.
 */
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";

import { walkPointAt, type WalkPoint } from "./walkPath";

/** How far each lane steps a chip down: one chip's height and its gap. */
const LANE_PX = 28;

/** How long a glide to a new place takes. */
const GLIDE_MS = 300;

export interface PointerMotion {
  /** Stands at a point at once. */
  readonly set: (x: number, y: number) => void;
  /** Eases to a point; at once with less motion. */
  readonly glide: (x: number, y: number) => void;
  /** Travels a path from where it stands; `origin` is read each frame (the screen it walks on). */
  readonly walk: (path: ReadonlyArray<WalkPoint>, origin: () => { x: number; y: number }) => void;
  /** Where it stands now, in the world, or null before it was placed. */
  readonly at: () => { x: number; y: number } | null;
  /** Whether it travels a walk now: a walk is interrupted only by a newer one. */
  readonly walking: () => boolean;
}

const ease = (t: number) => 1 - (1 - t) ** 3;

export function Pointer({
  colour,
  hue,
  glideMs = GLIDE_MS,
  children,
  label,
  roomRight,
  lane = 0,
  ref,
}: {
  /** A Mate's colour (`var(--zerops-mate-tint-*)`); absent for a person, who wears their hue. */
  readonly colour?: string | undefined;
  /** A person's hue: their pointer wears it as their avatar does (`person-to`). */
  readonly hue?: number | undefined;
  /** How long a glide to a new place takes: a person's pointer follows their moves closely. */
  readonly glideMs?: number;
  /** The chip under the arrow: who it is, and the press to follow them. */
  readonly children: ReactNode;
  readonly label: string;
  /** Whether the chip fits to the right of a world x; at the stage's edge it turns to the left. */
  readonly roomRight: (x: number) => boolean;
  /**
   * Among pointers standing close: 0 keeps its chip where it fits; 1 and more turn it to the left
   * and step it down a chip's height each, so no two chips cover each other.
   */
  readonly lane?: number;
  readonly ref: Ref<PointerMotion>;
}) {
  const root = useRef<HTMLDivElement>(null);
  const pulse = useRef<HTMLSpanElement>(null);
  const chip = useRef<HTMLDivElement>(null);
  const room = useRef(roomRight);
  useEffect(() => {
    room.current = roomRight;
  }, [roomRight]);
  const position = useRef<{ x: number; y: number } | null>(null);
  const frame = useRef(0);
  const walkingNow = useRef(false);
  const laneNow = useRef(lane);
  // The chip's side is chosen where the pointer is going, never while it travels: it never flickers.
  const sideFor = useCallback((x: number) => {
    const side = laneNow.current > 0 || !room.current(x) ? "left" : "right";
    if (chip.current && chip.current.dataset.side !== side) chip.current.dataset.side = side;
  }, []);
  useEffect(() => {
    laneNow.current = lane;
    const down = Math.max(0, lane - 1) * LANE_PX;
    if (chip.current) chip.current.style.translate = down === 0 ? "" : `0 ${String(down)}px`;
    const at = position.current;
    if (at) sideFor(at.x);
  }, [lane, sideFor]);

  useImperativeHandle(ref, () => {
    const draw = (x: number, y: number) => {
      position.current = { x, y };
      const element = root.current;
      if (!element) return;
      element.style.translate = `calc(var(--vx) * 1px + ${x}px * var(--vz)) calc(var(--vy) * 1px + ${y}px * var(--vz))`;
      element.style.visibility = "visible";
    };
    const stop = () => {
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = 0;
      walkingNow.current = false;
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
    return {
      at: () => position.current,
      walking: () => walkingNow.current,
      set: (x, y) => {
        stop();
        sideFor(x);
        draw(x, y);
      },
      glide: (x, y) => {
        stop();
        sideFor(x);
        const from = position.current;
        if (!from || prefersReducedMotion()) {
          draw(x, y);
          return;
        }
        const start = performance.now();
        const step = (now: number) => {
          const t = ease(Math.min(1, (now - start) / glideMs));
          draw(from.x + (x - from.x) * t, from.y + (y - from.y) * t);
          frame.current = t < 1 ? requestAnimationFrame(step) : 0;
        };
        frame.current = requestAnimationFrame(step);
      },
      walk: (path, origin) => {
        stop();
        const last = path.at(-1);
        if (!last) return;
        const o = origin();
        sideFor(o.x + last.x);
        walkingNow.current = true;
        const here = position.current ?? { x: o.x + path[0]!.x, y: o.y + path[0]!.y };
        // The path is the screen's; where it started from is too, so a screen moved meanwhile
        // carries the whole walk.
        const from = { x: here.x - o.x, y: here.y - o.y };
        const start = performance.now();
        const pulses = path.filter((point) => point.pulse).map((point) => point.t);
        const step = (now: number) => {
          const t = now - start;
          const shift = origin();
          const point = walkPointAt(path, from, t);
          draw(shift.x + point.x, shift.y + point.y);
          while (pulses.length > 0 && pulses[0]! <= t) {
            pulses.shift();
            ring();
          }
          if (t < last.t) frame.current = requestAnimationFrame(step);
          else {
            frame.current = 0;
            walkingNow.current = false;
          }
        };
        frame.current = requestAnimationFrame(step);
      },
    };
  }, [glideMs, sideFor]);

  return (
    <div
      aria-label={label}
      className="pointer-events-none invisible absolute top-0 left-0"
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
        className="absolute top-0 left-0 drop-shadow-xs"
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
      {/* Lower right of the tip, clear of the line it writes; turned left at the stage's edge. */}
      <div
        className="absolute top-5 left-3.5 data-[side=left]:right-1.5 data-[side=left]:left-auto"
        data-side="right"
        ref={chip}
      >
        {children}
      </div>
    </div>
  );
}
