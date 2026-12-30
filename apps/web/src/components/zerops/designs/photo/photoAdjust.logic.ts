/**
 * Adjustment layers' tables: curves and levels as 256 values for what is under the layer, which
 * the screen reads in its adjustment pass, and the dodge and burn arithmetic's tone weights. Pure.
 */

export type CurvePoint = readonly [number, number];

export type Adjustment =
  | { readonly kind: "curves"; readonly points: ReadonlyArray<CurvePoint> }
  | {
      readonly kind: "levels";
      /** Input black and white, the midtones' gamma (0.1…10), output black and white; 0…1. */
      readonly inBlack: number;
      readonly inWhite: number;
      readonly gamma: number;
      readonly outBlack: number;
      readonly outWhite: number;
    };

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
 * A smooth curve through the points that never overshoots between them (monotone cubic,
 * Fritsch and Carlson 1980), as 256 values 0…1.
 */
export function curveValues(points: ReadonlyArray<CurvePoint>): Float32Array {
  const pts = points.toSorted((a, b) => a[0] - b[0]);
  const out = new Float32Array(256);
  if (pts.length < 2) {
    for (let i = 0; i < 256; i++) out[i] = pts[0]?.[1] ?? i / 255;
    return out;
  }
  const n = pts.length;
  const dx: Array<number> = [];
  const slope: Array<number> = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(Math.max(1e-6, pts[i + 1]![0] - pts[i]![0]));
    slope.push((pts[i + 1]![1] - pts[i]![1]) / dx[i]!);
  }
  const m: Array<number> = [slope[0]!];
  for (let i = 1; i < n - 1; i++)
    m.push(slope[i - 1]! * slope[i]! <= 0 ? 0 : (slope[i - 1]! + slope[i]!) / 2);
  m.push(slope[n - 2]!);
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i]! / slope[i]!;
    const b = m[i + 1]! / slope[i]!;
    const h = Math.hypot(a, b);
    if (h > 3) {
      m[i] = (3 / h) * a * slope[i]!;
      m[i + 1] = (3 / h) * b * slope[i]!;
    }
  }
  let seg = 0;
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    if (x <= pts[0]![0]) out[i] = pts[0]![1];
    else if (x >= pts[n - 1]![0]) out[i] = pts[n - 1]![1];
    else {
      while (seg < n - 2 && x > pts[seg + 1]![0]) seg++;
      const t = (x - pts[seg]![0]) / dx[seg]!;
      const t2 = t * t;
      const t3 = t2 * t;
      const y =
        (2 * t3 - 3 * t2 + 1) * pts[seg]![1] +
        (t3 - 2 * t2 + t) * dx[seg]! * m[seg]! +
        (-2 * t3 + 3 * t2) * pts[seg + 1]![1] +
        (t3 - t2) * dx[seg]! * m[seg + 1]!;
      out[i] = Math.min(1, Math.max(0, y));
    }
  }
  return out;
}

/** The adjustment as 256 bytes: what each value under the layer becomes (all three channels alike). */
export function adjustmentTable(a: Adjustment): Uint8Array {
  const out = new Uint8Array(256);
  if (a.kind === "curves") {
    const v = curveValues(a.points);
    for (let i = 0; i < 256; i++) out[i] = Math.round(v[i]! * 255);
  } else {
    const span = Math.max(1e-6, a.inWhite - a.inBlack);
    for (let i = 0; i < 256; i++) {
      const x = Math.min(1, Math.max(0, (i / 255 - a.inBlack) / span));
      out[i] = Math.round((a.outBlack + (a.outWhite - a.outBlack) * x ** (1 / a.gamma)) * 255);
    }
  }
  return out;
}
