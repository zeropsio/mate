/**
 * Where a brush puts its dabs: along the path the pointer took, one dab every `spacing` of the
 * tip's width, its size and flow following the pen's pressure. Pure; the screen draws the dabs.
 */

export interface Brush {
  /** The tip's width at full pressure, in the layer's pixels. */
  readonly size: number;
  /** 0 soft … 1 hard. */
  readonly hardness: number;
  /** How much each dab adds, 0…1. */
  readonly flow: number;
  /** How far the stroke goes at most, 0…1: a stroke never covers more than this, however often it passes. */
  readonly opacity: number;
  /** Straight sRGB 0…1. */
  readonly color: readonly [number, number, number];
  /** A pen: its pressure makes the tip smaller and each dab lighter; a mouse presses fully. */
  readonly pen: boolean;
  /** Clone: the paint is the layer itself, from this far away (whole pixels). */
  readonly from?: { readonly dx: number; readonly dy: number };
  /** Heal: the stroke only marks the place; the screen shows it and takes it out at the end. */
  readonly marks?: true;
  /** Dodge or burn instead of paint: `opacity` is the exposure, the most a pixel moves in a stroke. */
  readonly tone?: { readonly burn: boolean; readonly range: "shadows" | "midtones" | "highlights" };
}

export interface PenSample {
  readonly x: number;
  readonly y: number;
  /** 0…1. */
  readonly pressure: number;
}

/** One dab: its centre, its radius, how much it adds. */
export interface Dab {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly a: number;
}

/** A stroke's walk: where the last dab fell and how far the path has gone since. */
export interface Walk {
  readonly last: PenSample;
  readonly carry: number;
}

/** A tip's width as a share of the gap between dabs. */
const SPACING = 0.12;

const flowAt = (brush: Brush, pressure: number) =>
  brush.flow * (brush.pen ? Math.max(0.05, pressure) : 1);

const radiusAt = (brush: Brush, pressure: number) =>
  Math.max(0.5, (brush.size / 2) * (brush.pen ? Math.max(0.05, pressure) : 1));

export function startWalk(brush: Brush, at: PenSample): { walk: Walk; dabs: Array<Dab> } {
  return {
    walk: { last: at, carry: 0 },
    dabs: [{ x: at.x, y: at.y, r: radiusAt(brush, at.pressure), a: flowAt(brush, at.pressure) }],
  };
}

/** The dabs from the walk's last point through `points`, and where the walk now stands. */
export function walkOn(
  brush: Brush,
  walk: Walk,
  points: ReadonlyArray<PenSample>,
): { walk: Walk; dabs: Array<Dab> } {
  const dabs: Array<Dab> = [];
  let { last, carry } = walk;
  for (const p of points) {
    const dx = p.x - last.x;
    const dy = p.y - last.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;
    // `carry` is how far the path has gone since the last dab; `s` how far along this segment.
    let s = 0;
    for (;;) {
      const pressure = last.pressure + ((p.pressure - last.pressure) * s) / len;
      const step = Math.max(0.5, 2 * radiusAt(brush, pressure) * SPACING);
      const need = step - carry;
      if (need > len - s) {
        carry += len - s;
        break;
      }
      s += need;
      carry = 0;
      const t = s / len;
      const at = last.pressure + (p.pressure - last.pressure) * t;
      dabs.push({
        x: last.x + dx * t,
        y: last.y + dy * t,
        r: radiusAt(brush, at),
        a: flowAt(brush, at),
      });
    }
    last = p;
  }
  return { walk: { last, carry }, dabs };
}

/** The box the dabs touch, in whole pixels. */
export function dabsBox(
  dabs: ReadonlyArray<Dab>,
): { x0: number; y0: number; x1: number; y1: number } | null {
  if (dabs.length === 0) return null;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const d of dabs) {
    x0 = Math.min(x0, d.x - d.r);
    y0 = Math.min(y0, d.y - d.r);
    x1 = Math.max(x1, d.x + d.r);
    y1 = Math.max(y1, d.y + d.r);
  }
  return {
    x0: Math.floor(x0) - 1,
    y0: Math.floor(y0) - 1,
    x1: Math.ceil(x1) + 1,
    y1: Math.ceil(y1) + 1,
  };
}
