/**
 * The path a writer's pointer travels over a walk (`FrameWalk`): one point per step, in the
 * world's coordinates, timed so the pointer reaches each step as its frame draws it in. Typed words
 * are crossed line by line at the speed they appear. A walk of many steps is thinned to a calm
 * path: the frame still draws every step at its time, the pointer passes through them at a steady
 * pace instead of darting to each.
 */
import type { Box } from "@t3tools/shared/design/model";

import type { WalkStep } from "../frame/protocol";

export interface WalkPoint {
  /** When the pointer is here, in ms after the walk began. */
  readonly t: number;
  readonly x: number;
  readonly y: number;
  /** Travel to this point at an even pace (typing), not eased. */
  readonly even: boolean;
  /** A colour changed here: the pointer marks it once. */
  readonly pulse: boolean;
}

/** The closest two waypoints of a thinned path may stand in time. */
const POINT_GAP_MS = 110;

/**
 * Where the pointer's tip rests on an element: at the foot of a line-sized one, so the name under
 * the tip stands clear of it; just inside the top left of a block, as a hand would place it.
 */
export function tipOn(box: Box): { x: number; y: number } {
  const x = box.x + Math.min(14, box.width / 2);
  return box.height <= 64
    ? { x, y: box.y + box.height }
    : { x, y: box.y + Math.min(10, box.height / 2) };
}

/** The walk's points, with `place` the screen's place in the world. */
export function walkPath(steps: ReadonlyArray<WalkStep>, place: Box): WalkPoint[] {
  const points: WalkPoint[] = [];
  const at = (x: number, y: number) => ({ x: place.x + x, y: place.y + y });
  for (const step of steps) {
    const lines = step.kind === "type" ? (step.lines ?? []) : [];
    if (lines.length > 0) {
      // Along each line the words fill, at the pace they appear.
      const total = lines.reduce((sum, line) => sum + line.width, 0) || 1;
      let t = step.at;
      for (const line of lines) {
        // At the foot of the line, so the name under the tip stands clear of the words it types.
        const y = line.y + line.height;
        points.push({ t, ...at(line.x, y), even: points.length > 0 && t > step.at, pulse: false });
        t += (step.span * line.width) / total;
        points.push({ t, ...at(line.x + line.width, y), even: true, pulse: false });
      }
      continue;
    }
    const tip = tipOn(step.box);
    points.push({ t: step.at, ...at(tip.x, tip.y), even: false, pulse: step.kind === "colour" });
  }
  return thin(points);
}

/** Every point when they stand apart in time; else a steady subset that keeps the ends and typing. */
function thin(points: ReadonlyArray<WalkPoint>): WalkPoint[] {
  const kept: WalkPoint[] = [];
  for (const [index, point] of points.entries()) {
    const last = kept.at(-1);
    const end = index === points.length - 1;
    if (!last || end || point.even || point.pulse || point.t - last.t >= POINT_GAP_MS) {
      kept.push(point);
    }
  }
  return kept;
}

/** Where the pointer stands `t` ms into its path, coming from `from`. */
export function walkPointAt(
  path: ReadonlyArray<WalkPoint>,
  from: { x: number; y: number },
  t: number,
): { x: number; y: number } {
  let previous = { t: 0, x: from.x, y: from.y };
  for (const point of path) {
    if (t < point.t) {
      const span = point.t - previous.t;
      const share = span <= 0 ? 1 : (t - previous.t) / span;
      const eased = point.even ? share : easeInOut(share);
      return {
        x: previous.x + (point.x - previous.x) * eased,
        y: previous.y + (point.y - previous.y) * eased,
      };
    }
    previous = point;
  }
  return { x: previous.x, y: previous.y };
}

/** Where a path ends: the still mark under reduced motion. */
export function walkEnd(path: ReadonlyArray<WalkPoint>): { x: number; y: number } | null {
  const last = path.at(-1);
  return last ? { x: last.x, y: last.y } : null;
}

/** The world box a walk covers, for a follower's view. */
export function walkBounds(path: ReadonlyArray<WalkPoint>): Box | null {
  if (path.length === 0) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of path) {
    left = Math.min(left, point.x);
    top = Math.min(top, point.y);
    right = Math.max(right, point.x);
    bottom = Math.max(bottom, point.y);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
