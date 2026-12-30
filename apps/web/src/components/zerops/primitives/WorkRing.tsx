/**
 * The one sign that work is being done: a thin line around whoever does it, a gap out from their own
 * outline, with a bright third travelling along it. A face draws it itself (`MateFace`'s `ring`), so
 * the line turns, hops and leans with the shape; several faces share one circle (`FaceCluster`), and
 * the Chief's mark wears its silhouette. Nothing else turns around a face. Work with no one face to it
 * (a crew's, a check, a merge, a release) turns on its stop's own ring instead (`StopGlyph`).
 *
 * Every bright third on the page travels in one step, so a menu full of them reads as one calm
 * movement. The line fades in as work starts and out as it ends, its place kept, so nothing moves
 * beside it. Transform and opacity only: the line is a still mask and the third a wedge turning
 * under it, since a dash moved along a path repaints on every frame. At rest and out of sight
 * nothing turns, and under reduced motion the third stands still at the top.
 */
import { MATE_MARK, MATE_SHAPES, type MateShapeId } from "@t3tools/shared/brand";
import { useLayoutEffect, useRef, type CSSProperties } from "react";

import { cn } from "~/lib/utils";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { whileSeen } from "~/lib/whileSeen";

/** One turn: slow enough to stand in the corner of the eye. */
const TURN_MS = 2400;
const GAP_PX = 2.5;
/** The shared circle stands further out: nearer, the lower faces' own edges cut into it. */
const CIRCLE_GAP_PX = 4;
const LINE_PX = 1.5;

/** The bright third, about the point the outline turns about. */
const THIRD = "conic-gradient(at var(--work-ring-origin), currentColor 120deg, transparent 0)";

/** Undoes the turn of the face's body around it (`mate-face-turn`), about the line's own centre. */
const LEVEL = {
  "--mate-face-origin": "var(--work-ring-origin)",
  "--mate-face-turn-way": -1,
} as CSSProperties;

/**
 * What it goes around: a Mate's shape, the product's mark, the circle several faces share, a stop's
 * own ring, or main's branch, which keeps its size inside it.
 */
type WorkRingOutline = MateShapeId | "mark" | "circle" | "stop" | "branch";

/** The mark's height is its box's; its width is centred in it. */
const MARK_SCALE = 100 / 52;
const MARK = {
  d: MATE_MARK.silhouette,
  origin: [50, 50],
  place: `translate(${50 - 21.6 * MARK_SCALE} ${50 - 25.685 * MARK_SCALE}) scale(${MARK_SCALE})`,
  scale: MARK_SCALE,
} as const;
const CIRCLE = {
  d: "M50 2A48 48 0 1 1 50 98A48 48 0 1 1 50 2Z",
  origin: [50, 50],
} as const;

/** A stop's own ring (`StopGlyph`), where the line lands on it: no face stands inside. */
const STOP = {
  d: "M50 12.5A37.5 37.5 0 1 1 50 87.5A37.5 37.5 0 1 1 50 12.5Z",
  origin: [50, 50],
} as const;

const gapOf = (around: WorkRingOutline): number =>
  around === "circle" || around === "branch" ? CIRCLE_GAP_PX : around === "stop" ? 0 : GAP_PX;

/**
 * How far the light reaches past the face's own 100-box: over its line and a clear pixel, in whole
 * pixels, and no further. Cut by what clips a face's seat, it showed past the mask as a square
 * while a popover grew in.
 */
const reachOf = (around: WorkRingOutline, size: number): number =>
  (Math.ceil(gapOf(around) + LINE_PX / 2 + 1) * 100) / size;

const masks = new Map<string, string>();

/** The line as a mask, over the light's whole reach. */
function lineMask(around: WorkRingOutline, size: number): string {
  const key = `${around} ${size}`;
  const known = masks.get(key);
  if (known !== undefined) return known;
  const { d, origin } =
    around === "mark"
      ? MARK
      : around === "circle" || around === "branch"
        ? CIRCLE
        : around === "stop"
          ? STOP
          : MATE_SHAPES[around];
  const out = (size + 2 * gapOf(around)) / size;
  const reach = reachOf(around, size);
  const [x, y] = origin;
  const width = (LINE_PX * 100) / size / out / (around === "mark" ? MARK.scale : 1);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-reach} ${-reach} ${100 + 2 * reach} ${100 + 2 * reach}">` +
    `<g transform="translate(${x} ${y}) scale(${out}) translate(${-x} ${-y})">` +
    `<path d="${d}" transform="${around === "mark" ? MARK.place : ""}" fill="none" stroke="#000" ` +
    `stroke-width="${width}" stroke-linejoin="round"/></g></svg>`;
  const mask = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  masks.set(key, mask);
  return mask;
}

export function WorkRing({
  on,
  around,
  size,
  quiet = false,
}: {
  /** Whoever it is around works now. */
  readonly on: boolean;
  readonly around: WorkRingOutline;
  /** The box it goes around, in pixels: the gap and the line are drawn for it. */
  readonly size: number;
  /** Around a colleague's grey face: the line in the menu's grey. */
  readonly quiet?: boolean | undefined;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (node === null || !on || prefersReducedMotion()) return;
    const turn = node.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], {
      duration: TURN_MS,
      iterations: Number.POSITIVE_INFINITY,
    });
    // From the page's own start, whenever this one began: every third stands at the same angle.
    turn.startTime = 0;
    const stop = whileSeen(node, (seen) => {
      if (seen) {
        turn.play();
        turn.startTime = 0;
      } else turn.pause();
    });
    return () => {
      stop();
      turn.cancel();
    };
  }, [on]);
  const [x, y] =
    around === "mark" || around === "circle" || around === "stop" || around === "branch"
      ? CIRCLE.origin
      : MATE_SHAPES[around].origin;
  const mask = lineMask(around, size);
  const reach = reachOf(around, size);
  const along = (at: number) => `${((at + reach) * 100) / (100 + 2 * reach)}%`;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute overflow-clip bg-current/20 transition-opacity duration-200 ease-out-strong motion-reduce:transition-none",
        // On a stop it is the stop's own ring, in its ink: the role's teal is for whoever has a face.
        around === "stop" || around === "branch"
          ? "text-foreground"
          : quiet
            ? "text-status-off"
            : "text-update-role",
        on ? "opacity-100" : "opacity-0",
      )}
      data-work-ring={on ? "on" : "off"}
      style={
        {
          "--work-ring-origin": `${along(x)} ${along(y)}`,
          inset: `${-reach}%`,
          maskImage: mask,
          maskSize: "100% 100%",
        } as CSSProperties
      }
    >
      {/* A body of the face's own turned the other way, so the third travels evenly. */}
      <span className="absolute inset-0" data-mate-face-body="" style={LEVEL}>
        <span
          className="absolute inset-0 origin-(--work-ring-origin)"
          ref={ref}
          style={{ backgroundImage: THIRD }}
        />
      </span>
    </span>
  );
}
