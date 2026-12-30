/**
 * Adjustment layers' tables: curves and levels as 256 values for what is under the layer, which
 * the screen reads in its adjustment pass, and the dodge and burn arithmetic's tone weights. Pure.
 */

export type CurvePoint = readonly [number, number];

export type Adjustment =
  | {
      readonly kind: "curves";
      readonly points: ReadonlyArray<CurvePoint>;
      /** Red, green and blue's own curves, before the one for all (from a Photoshop file). */
      readonly channels?: ReadonlyArray<ReadonlyArray<CurvePoint>>;
    }
  | {
      readonly kind: "levels";
      /** Red, green and blue's own levels, before the ones for all (from a Photoshop file). */
      readonly channels?: ReadonlyArray<LevelsValues>;
      /** Input black and white, the midtones' gamma (0.1…10), output black and white; 0…1. */
      readonly inBlack: number;
      readonly inWhite: number;
      readonly gamma: number;
      readonly outBlack: number;
      readonly outWhite: number;
    };

export interface LevelsValues {
  readonly inBlack: number;
  readonly inWhite: number;
  readonly gamma: number;
  readonly outBlack: number;
  readonly outWhite: number;
}

export const FLAT_CURVE: ReadonlyArray<CurvePoint> = [
  [0, 0],
  [1, 1],
];

export const PLAIN_LEVELS: Extract<Adjustment, { kind: "levels" }> = {
  kind: "levels",
  inBlack: 0,
  inWhite: 1,
  gamma: 1,
  outBlack: 0,
  outWhite: 1,
};

/**
 * A smooth curve through the points, as Photoshop draws curves: a natural cubic spline (no bend at
 * its ends), held to 0…1, flat beyond the first and last point. 256 values.
 */
export function curveValues(points: ReadonlyArray<CurvePoint>): Float32Array {
  const pts = points.toSorted((a, b) => a[0] - b[0]);
  const out = new Float32Array(256);
  if (pts.length < 2) {
    for (let i = 0; i < 256; i++) out[i] = pts[0]?.[1] ?? i / 255;
    return out;
  }
  const n = pts.length;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  // Second derivatives at the points (tridiagonal solve, zero at both ends).
  const m = new Float64Array(n);
  const u = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const sig = (xs[i]! - xs[i - 1]!) / Math.max(1e-9, xs[i + 1]! - xs[i - 1]!);
    const p = sig * m[i - 1]! + 2;
    m[i] = (sig - 1) / p;
    const d =
      (ys[i + 1]! - ys[i]!) / Math.max(1e-9, xs[i + 1]! - xs[i]!) -
      (ys[i]! - ys[i - 1]!) / Math.max(1e-9, xs[i]! - xs[i - 1]!);
    u[i] = ((6 * d) / Math.max(1e-9, xs[i + 1]! - xs[i - 1]!) - sig * u[i - 1]!) / p;
  }
  m[n - 1] = 0;
  for (let k = n - 2; k >= 0; k--) m[k] = m[k]! * m[k + 1]! + u[k]!;
  let seg = 0;
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    let y: number;
    if (x <= xs[0]!) y = ys[0]!;
    else if (x >= xs[n - 1]!) y = ys[n - 1]!;
    else {
      while (seg < n - 2 && x > xs[seg + 1]!) seg++;
      const h = Math.max(1e-9, xs[seg + 1]! - xs[seg]!);
      const a = (xs[seg + 1]! - x) / h;
      const b = (x - xs[seg]!) / h;
      y =
        a * ys[seg]! +
        b * ys[seg + 1]! +
        ((a * a * a - a) * m[seg]! + (b * b * b - b) * m[seg + 1]!) * ((h * h) / 6);
    }
    out[i] = Math.min(1, Math.max(0, y));
  }
  return out;
}

const levelsValues = (l: LevelsValues): Float32Array => {
  const out = new Float32Array(256);
  const span = Math.max(1e-6, l.inWhite - l.inBlack);
  for (let i = 0; i < 256; i++) {
    const x = Math.min(1, Math.max(0, (i / 255 - l.inBlack) / span));
    out[i] = l.outBlack + (l.outWhite - l.outBlack) * x ** (1 / l.gamma);
  }
  return out;
};

/**
 * The adjustment's table: 256 × RGBA bytes, what each value becomes in red, green and blue by
 * their own curves (alike when there are none), and in alpha the one for all, applied after them.
 */
export function adjustmentTable(a: Adjustment): Uint8Array {
  const all = a.kind === "curves" ? curveValues(a.points) : levelsValues(a);
  const own = (c: number): Float32Array | null => {
    if (a.kind === "curves") {
      const pts = a.channels?.[c];
      return pts && pts.length >= 2 ? curveValues(pts) : null;
    }
    const l = a.channels?.[c];
    return l ? levelsValues(l) : null;
  };
  const out = new Uint8Array(1024);
  const channels = [own(0), own(1), own(2)];
  for (let i = 0; i < 256; i++) {
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round((channels[c]?.[i] ?? i / 255) * 255);
    out[i * 4 + 3] = Math.round(all[i]! * 255);
  }
  return out;
}
