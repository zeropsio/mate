/**
 * Layers of light: curves and levels as tables of 256 values for what is under the layer, which
 * the screen reads in its adjustment pass; hue and saturation as three amounts the screen works
 * itself; the grey a press picks for the curves; what is under a layer counted for its histogram.
 * Pure.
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
      readonly kind: "hue";
      /** Turned round the colour wheel, −180…180°. */
      readonly hue: number;
      /** Less or more colourful, −1 (grey) … 1 (twice). */
      readonly saturation: number;
      /** Towards black or white, −1…1. */
      readonly lightness: number;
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

export const PLAIN_HUE: Extract<Adjustment, { kind: "hue" }> = {
  kind: "hue",
  hue: 0,
  saturation: 0,
  lightness: 0,
};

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
export function adjustmentTable(a: Exclude<Adjustment, { kind: "hue" }>): Uint8Array {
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

/** What is under a layer, counted: how much of it stands at each of 256 values, by light and by channel. */
export interface Histogram {
  /** Light (Rec. 709), red, green, blue. */
  readonly light: Float32Array;
  readonly red: Float32Array;
  readonly green: Float32Array;
  readonly blue: Float32Array;
}

/**
 * The histogram of straight RGBA pixels, each counted as much as it shows (its alpha) and as
 * `weight` lets it (a layer's mask, a byte a pixel).
 */
export function histogramOf(pixels: Uint8Array, weight: Uint8Array | null): Histogram {
  const light = new Float32Array(256),
    red = new Float32Array(256),
    green = new Float32Array(256),
    blue = new Float32Array(256);
  const n = pixels.length / 4;
  for (let i = 0; i < n; i++) {
    const k = pixels[i * 4 + 3]! * (weight ? weight[i]! : 255);
    if (k === 0) continue;
    const r = pixels[i * 4]!,
      g = pixels[i * 4 + 1]!,
      b = pixels[i * 4 + 2]!;
    red[r]! += k;
    green[g]! += k;
    blue[b]! += k;
    light[Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)]! += k;
  }
  return { light, red, green, blue };
}

/**
 * Curves that make `colour` (0…1 each, as it stands under the layer) a grey of the same light: each
 * channel's own curve a straight line from black, steeper or flatter by as much as that channel is
 * off. A colour cast of the light is a gain on each channel, which a straight line takes away in
 * the dark and the light alike (a bent curve only near the colour picked). The curve for all is
 * kept.
 */
export function greyCurves(
  curves: Extract<Adjustment, { kind: "curves" }>,
  colour: readonly [number, number, number],
): Extract<Adjustment, { kind: "curves" }> {
  const grey = 0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2];
  return {
    ...curves,
    channels: colour.map((v): ReadonlyArray<CurvePoint> => {
      const k = grey / Math.max(1 / 255, v);
      return k <= 1
        ? [
            [0, 0],
            [1, k],
          ]
        : [
            [0, 0],
            [1 / k, 1],
          ];
    }),
  };
}
