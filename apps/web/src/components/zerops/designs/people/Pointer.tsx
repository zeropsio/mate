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

import { chase, walkTargetAt, type Motion, type WalkPoint } from "./walkPath";

/** How far each lane steps a chip down: one chip's height and its gap. */
const LANE_PX = 28;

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

/** How stiffly a walking pointer chases its target (rad/s): calm, and close behind it. */
const WALK_STIFFNESS = 13;
/** How far ahead its target runs, so the pointer reaches each step as it draws in (2 / stiffness). */
const WALK_LEAD_MS = 2000 / WALK_STIFFNESS;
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
  roomRight,
  chipFits,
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
   * Where the chip may stand for a tip at a world point, given its size in the stage's pixels: to
   * the right, and below. Absent: right where `roomRight` says, always below.
   */
  readonly chipFits?:
    | ((
        tip: { readonly x: number; readonly y: number },
        size: { readonly width: number; readonly height: number },
      ) => {
        readonly right: boolean;
        readonly below: boolean;
        /** Whether the left has the room; without it the chip never turns there. Absent: it has. */
        readonly left?: boolean;
        /** Off the tip altogether, in the stage's pixels from where it stands right and below. */
        readonly shift?: { readonly x: number; readonly y: number };
      })
    | undefined;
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
  const fits = useRef(chipFits);
  useEffect(() => {
    room.current = roomRight;
    fits.current = chipFits;
  }, [chipFits, roomRight]);
  const position = useRef<{ x: number; y: number } | null>(null);
  const frame = useRef(0);
  const walkingNow = useRef(false);
  const laneNow = useRef(lane);
  // The chip's side is chosen where the pointer is going, never while it travels: it never flickers.
  const sideFor = useCallback((x: number, y: number) => {
    const element = chip.current;
    if (!element) return;
    const size = { width: element.offsetWidth, height: element.offsetHeight };
    const fit = fits.current?.({ x, y }, size) ?? { right: room.current(x), below: true };
    const shift = fit.shift ?? null;
    const side =
      shift === null && fit.left !== false && (laneNow.current > 0 || !fit.right)
        ? "left"
        : "right";
    if (element.dataset.side !== side) element.dataset.side = side;
    // Turned left it is clear of the first; kept at the right it steps down for each before it.
    const lanes = side === "left" ? laneNow.current - 1 : laneNow.current;
    const down = shift === null ? Math.max(0, lanes) * LANE_PX : 0;
    const translate =
      shift === null
        ? down === 0
          ? ""
          : `0 ${String(down)}px`
        : `${String(Math.round(shift.x))}px ${String(Math.round(shift.y))}px`;
    if (element.style.translate !== translate) element.style.translate = translate;
    const above = fit.below || shift !== null ? undefined : "";
    if (element.dataset.above !== above) {
      if (above === undefined) delete element.dataset.above;
      else element.dataset.above = above;
    }
  }, []);
  useEffect(() => {
    laneNow.current = lane;
    const at = position.current;
    if (at) sideFor(at.x, at.y);
  }, [lane, sideFor]);
  // A chip that grows where it rests (a pause said on it) is placed again for its new size.
  useEffect(() => {
    const element = chip.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const at = position.current;
      if (at && !walkingNow.current) sideFor(at.x, at.y);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [sideFor]);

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
      readonly stiffness: number;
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
      chase(motion, target, aim.stiffness, Math.max(0, (now - last) / 1000), fastest);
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
        sideFor(x, y);
        motion.vx = 0;
        motion.vy = 0;
        draw(x, y);
      },
      glide: (x, y, ms = glideMs) => {
        sideFor(x, y);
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
        sideFor(o.x + end.x, o.y + end.y);
        const here = position.current ?? { x: o.x + path[0]!.x, y: o.y + path[0]!.y };
        if (!position.current) draw(here.x, here.y);
        // The path is the screen's; where it started from is too, so a screen moved meanwhile
        // carries the whole walk. The target runs a little ahead, so the pointer chasing it is
        // at each step as the frame draws it in.
        const from = { x: here.x - o.x, y: here.y - o.y };
        const start = performance.now();
        walkingNow.current = true;
        go({
          at: (now) => {
            const shift = origin();
            const point = walkTargetAt(path, from, now - start + WALK_LEAD_MS);
            return { x: shift.x + point.x, y: shift.y + point.y };
          },
          until: start + end.t,
          stiffness: WALK_STIFFNESS,
          pulses: path.filter((point) => point.pulse).map((point) => point.t),
          start,
        });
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
      {/* Lower right of the tip, clear of the line it writes; turned left, or above the tip, where
          it would leave its page or the stage. */}
      <div
        className="absolute top-5 left-3.5 data-[side=left]:right-1.5 data-[side=left]:left-auto data-above:top-auto data-above:bottom-1"
        data-side="right"
        ref={chip}
      >
        {children}
      </div>
    </div>
  );
}
