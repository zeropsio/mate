// Where a layer's own pixels stand in the picture. A layer is w × h pixels of its own; its middle
// stands at (x + w/2, y + h/2), and it is drawn sx × sy as large and turned `turn` degrees
// (clockwise, as the screen sees it) round that middle. Its pixels never change by being placed:
// only a written file holds them resampled.

import type { Point } from "@t3tools/shared/design/model";

export interface Placed {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly sx?: number | undefined;
  readonly sy?: number | undefined;
  readonly turn?: number | undefined;
}

/** A box in a layer's own pixels: the part of it that is painted. */
export interface OwnBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A placed box as the picture sees it: its middle, its size there and its turn. */
export interface SeenPlace {
  readonly cx: number;
  readonly cy: number;
  readonly w: number;
  readonly h: number;
  readonly turn: number;
}

export const isPlain = (l: Placed): boolean =>
  (l.sx ?? 1) === 1 && (l.sy ?? 1) === 1 && (l.turn ?? 0) === 0;

const parts = (l: Placed) => {
  const t = ((l.turn ?? 0) * Math.PI) / 180;
  return {
    cos: Math.cos(t),
    sin: Math.sin(t),
    sx: l.sx ?? 1,
    sy: l.sy ?? 1,
    cx: l.x + l.w / 2,
    cy: l.y + l.h / 2,
  };
};

/** A picture point in the layer's own pixels. */
export function ownPoint(l: Placed, p: Point): Point {
  const { cos, sin, sx, sy, cx, cy } = parts(l);
  const dx = p.x - cx;
  const dy = p.y - cy;
  return { x: (cos * dx + sin * dy) / sx + l.w / 2, y: (-sin * dx + cos * dy) / sy + l.h / 2 };
}

/** A point of the layer's own pixels in the picture. */
export function picturePoint(l: Placed, u: Point): Point {
  const { cos, sin, sx, sy, cx, cy } = parts(l);
  const ux = (u.x - l.w / 2) * sx;
  const uy = (u.y - l.h / 2) * sy;
  return { x: cx + cos * ux - sin * uy, y: cy + sin * ux + cos * uy };
}

/** A move of the picture (a clone's reach) in the layer's own pixels. */
export function ownMove(l: Placed, d: Point): Point {
  const { cos, sin, sx, sy } = parts(l);
  return { x: (cos * d.x + sin * d.y) / sx, y: (-sin * d.x + cos * d.y) / sy };
}

/** How large the layer's pixels are drawn, the smaller way: a brush tip's size in its own pixels. */
export const ownScale = (l: Placed): number => Math.min(Math.abs(l.sx ?? 1), Math.abs(l.sy ?? 1));

/**
 * The screen's arithmetic: picture → own (`inv`, rows) and own → picture (`fwd`, rows), round the
 * layer's middle (`mid`).
 */
export function layerRows(l: Placed): {
  inv: [number, number, number, number];
  fwd: [number, number, number, number];
  mid: [number, number];
} {
  const { cos, sin, sx, sy, cx, cy } = parts(l);
  return {
    inv: [cos / sx, sin / sx, -sin / sy, cos / sy],
    fwd: [cos * sx, -sin * sy, sin * sx, cos * sy],
    mid: [cx, cy],
  };
}

/** A box of the layer's own pixels as the picture sees it. */
export function seenPlace(l: Placed, b: OwnBox): SeenPlace {
  const m = picturePoint(l, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
  return {
    cx: m.x,
    cy: m.y,
    w: b.w * Math.abs(l.sx ?? 1),
    h: b.h * Math.abs(l.sy ?? 1),
    turn: l.turn ?? 0,
  };
}

/** The picture pixels a box of the layer's own pixels covers, whole. */
export function boundsIn(l: Placed, b: OwnBox): { x: number; y: number; w: number; h: number } {
  const corners = [
    picturePoint(l, { x: b.x, y: b.y }),
    picturePoint(l, { x: b.x + b.w, y: b.y }),
    picturePoint(l, { x: b.x, y: b.y + b.h }),
    picturePoint(l, { x: b.x + b.w, y: b.y + b.h }),
  ];
  const x0 = Math.floor(Math.min(...corners.map((c) => c.x)));
  const y0 = Math.floor(Math.min(...corners.map((c) => c.y)));
  const x1 = Math.ceil(Math.max(...corners.map((c) => c.x)));
  const y1 = Math.ceil(Math.max(...corners.map((c) => c.y)));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * The layer placed so that its painted box `b` is seen as `to`: its scale from the box's size, its
 * middle from the box's. Unscaled and unturned it stands on whole pixels, so a move keeps every
 * pixel as it is. A side in `flip` turns over (a handle pulled past the opposite edge): the layer
 * is drawn mirrored that way, from how it stood.
 */
export function placeTo(
  l: Placed,
  b: OwnBox,
  to: SeenPlace,
  keep: boolean,
  flip: { readonly x: boolean; readonly y: boolean } = { x: false, y: false },
): { x: number; y: number; sx: number; sy: number; turn: number } {
  const was = { x: Math.sign(l.sx ?? 1) || 1, y: Math.sign(l.sy ?? 1) || 1 };
  // A scale a rounding away from its own size is its own size: the layer stays plain.
  const own = (v: number) => (Math.abs(v - 1) < 1e-9 ? 1 : v);
  const ax = own(Math.abs(to.w / b.w));
  // Kept, it keeps the shape it had (a layer freed before stays as it was freed).
  const ay = own(keep ? ax * Math.abs((l.sy ?? 1) / (l.sx ?? 1)) : Math.abs(to.h / b.h));
  const sx = ax * was.x * (flip.x ? -1 : 1);
  const sy = ay * was.y * (flip.y ? -1 : 1);
  const turned = { ...l, sx, sy, turn: to.turn, x: 0, y: 0 };
  // Where the box's middle would stand with the layer's middle at (w/2, h/2): move it to `to`.
  const m = picturePoint(turned, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
  let x = to.cx - m.x;
  let y = to.cy - m.y;
  if (sx === 1 && sy === 1 && to.turn === 0) {
    x = Math.round(x);
    y = Math.round(y);
  }
  return { x, y, sx, sy, turn: to.turn };
}

/** How a scale is said: one figure while the shape is kept, two once it is not. */
export function scaleWords(l: Pick<Placed, "sx" | "sy">): string {
  const sx = Math.round(Math.abs(l.sx ?? 1) * 100);
  const sy = Math.round(Math.abs(l.sy ?? 1) * 100);
  return sx === sy ? `${sx} %` : `${sx} × ${sy} %`;
}
