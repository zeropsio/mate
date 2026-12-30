/**
 * The matte step: a cut-out model's small, soft answer (which pixels are the subject) brought up
 * to the picture's own size along the picture's own edges, by a guided filter (He, Sun and Tang,
 * "Guided Image Filtering", 2010, with the picture's colour as the guide): inside a small window
 * the matte is taken as a linear function of the colour, so where the colour has an edge (a plume,
 * a twig) the matte gets it too. Solved on a reduced copy and applied at full size ("Fast Guided
 * Filter", He and Sun, 2015). Pure; it runs in the editor's worker.
 */

export interface MatteInput {
  /** The layer's pixels, straight RGBA. */
  readonly pixels: Uint8Array;
  readonly w: number;
  readonly h: number;
  /** The model's answer, 0…1 a pixel, `mw` × `mh`, stretched over the whole layer. */
  readonly matte: Float32Array;
  readonly mw: number;
  readonly mh: number;
}

/** The reduced copy's longer side, the window's radius on it, and how much the matte may vary. */
const WORK_SIDE = 1024;
const RADIUS = 6;
const EPS = 1e-3;

/** The subject as a mask the layer's size, a byte a pixel. */
export function refineMatte({ pixels, w, h, matte, mw, mh }: MatteInput): Uint8Array {
  const k = Math.min(1, WORK_SIDE / Math.max(w, h));
  const sw = Math.max(1, Math.round(w * k));
  const sh = Math.max(1, Math.round(h * k));
  const n = sw * sh;
  // The reduced guide (colour, box-averaged) and the matte at the same size.
  const ir = new Float32Array(n),
    ig = new Float32Array(n),
    ib = new Float32Array(n),
    p = new Float32Array(n);
  for (let y = 0; y < sh; y++) {
    const fy0 = Math.floor((y * h) / sh),
      fy1 = Math.max(fy0 + 1, Math.floor(((y + 1) * h) / sh));
    for (let x = 0; x < sw; x++) {
      const fx0 = Math.floor((x * w) / sw),
        fx1 = Math.max(fx0 + 1, Math.floor(((x + 1) * w) / sw));
      let r = 0,
        g = 0,
        b = 0,
        c = 0;
      for (let yy = fy0; yy < fy1; yy += 1)
        for (let xx = fx0; xx < fx1; xx += 1) {
          const o = (yy * w + xx) * 4;
          r += pixels[o]!;
          g += pixels[o + 1]!;
          b += pixels[o + 2]!;
          c++;
        }
      const i = y * sw + x;
      ir[i] = r / c / 255;
      ig[i] = g / c / 255;
      ib[i] = b / c / 255;
      p[i] = sample(matte, mw, mh, ((x + 0.5) / sw) * mw - 0.5, ((y + 0.5) / sh) * mh - 0.5);
    }
  }
  const mean = (src: Float32Array) => boxMean(src, sw, sh, RADIUS);
  const mR = mean(ir),
    mG = mean(ig),
    mB = mean(ib),
    mP = mean(p);
  const prod = (a: Float32Array, b: Float32Array) => {
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) o[i] = a[i]! * b[i]!;
    return o;
  };
  const cRP = mean(prod(ir, p)),
    cGP = mean(prod(ig, p)),
    cBP = mean(prod(ib, p));
  const vRR = mean(prod(ir, ir)),
    vRG = mean(prod(ir, ig)),
    vRB = mean(prod(ir, ib)),
    vGG = mean(prod(ig, ig)),
    vGB = mean(prod(ig, ib)),
    vBB = mean(prod(ib, ib));
  const aR = new Float32Array(n),
    aG = new Float32Array(n),
    aB = new Float32Array(n),
    bb = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // Covariance of the colour (3 × 3) plus eps, solved against the colour–matte covariance.
    const rr = vRR[i]! - mR[i]! * mR[i]! + EPS,
      rg = vRG[i]! - mR[i]! * mG[i]!,
      rb = vRB[i]! - mR[i]! * mB[i]!,
      gg = vGG[i]! - mG[i]! * mG[i]! + EPS,
      gb = vGB[i]! - mG[i]! * mB[i]!,
      bq = vBB[i]! - mB[i]! * mB[i]! + EPS;
    const cr = cRP[i]! - mR[i]! * mP[i]!,
      cg = cGP[i]! - mG[i]! * mP[i]!,
      cb = cBP[i]! - mB[i]! * mP[i]!;
    const i00 = gg * bq - gb * gb,
      i01 = rb * gb - rg * bq,
      i02 = rg * gb - rb * gg,
      i11 = rr * bq - rb * rb,
      i12 = rb * rg - rr * gb,
      i22 = rr * gg - rg * rg;
    const det = rr * i00 + rg * i01 + rb * i02;
    const a0 = (cr * i00 + cg * i01 + cb * i02) / det,
      a1 = (cr * i01 + cg * i11 + cb * i12) / det,
      a2 = (cr * i02 + cg * i12 + cb * i22) / det;
    aR[i] = a0;
    aG[i] = a1;
    aB[i] = a2;
    bb[i] = mP[i]! - a0 * mR[i]! - a1 * mG[i]! - a2 * mB[i]!;
  }
  const maR = mean(aR),
    maG = mean(aG),
    maB = mean(aB),
    mb = mean(bb);
  // Applied at full size: the coefficients brought up, the full-size colour as it is.
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const sy = ((y + 0.5) / h) * sh - 0.5;
    for (let x = 0; x < w; x++) {
      const sx = ((x + 0.5) / w) * sw - 0.5;
      const o = (y * w + x) * 4;
      const q =
        sample(maR, sw, sh, sx, sy) * (pixels[o]! / 255) +
        sample(maG, sw, sh, sx, sy) * (pixels[o + 1]! / 255) +
        sample(maB, sw, sh, sx, sy) * (pixels[o + 2]! / 255) +
        sample(mb, sw, sh, sx, sy);
      out[y * w + x] = Math.max(0, Math.min(255, Math.round(q * 255)));
    }
  }
  return out;
}

/** Bilinear at (x, y), edges held. */
function sample(src: Float32Array, w: number, h: number, x: number, y: number): number {
  const cx = Math.max(0, Math.min(w - 1, x)),
    cy = Math.max(0, Math.min(h - 1, y));
  const x0 = Math.floor(cx),
    y0 = Math.floor(cy);
  const x1 = Math.min(w - 1, x0 + 1),
    y1 = Math.min(h - 1, y0 + 1);
  const fx = cx - x0,
    fy = cy - y0;
  const top = src[y0 * w + x0]! * (1 - fx) + src[y0 * w + x1]! * fx;
  const bottom = src[y1 * w + x0]! * (1 - fx) + src[y1 * w + x1]! * fx;
  return top * (1 - fy) + bottom * fy;
}

/** The mean over a (2r+1)² window, edges cut (summed-area table). */
function boxMean(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += src[y * w + x]!;
      sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1]! + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r),
      y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r),
        x1 = Math.min(w, x + r + 1);
      const s =
        sat[y1 * (w + 1) + x1]! -
        sat[y0 * (w + 1) + x1]! -
        sat[y1 * (w + 1) + x0]! +
        sat[y0 * (w + 1) + x0]!;
      out[y * w + x] = s / ((y1 - y0) * (x1 - x0));
    }
  }
  return out;
}
