/**
 * Selections as masks the picture's size, a byte a pixel (0 out, 255 in, between: partly in):
 * the magic wand, the lasso, feathering and how a new selection meets the one there is. Pure; it
 * runs in the editor's worker.
 */

export type SelectOp = "replace" | "add" | "subtract" | "intersect";

export interface Size {
  readonly w: number;
  readonly h: number;
}

/**
 * The pixels like the one at (x, y) on a layer standing at (`ox`, `oy`) in a picture of `size`:
 * each channel within `tolerance` (0…255, as Photoshop counts it), only those touching it when
 * `contiguous`. The edge is softened by a pixel, as an anti-aliased wand's is.
 */
export function wand(
  pixels: Uint8Array,
  layer: Size,
  ox: number,
  oy: number,
  size: Size,
  x: number,
  y: number,
  tolerance: number,
  contiguous: boolean,
): Uint8Array {
  const { w, h } = layer;
  const out = new Uint8Array(size.w * size.h);
  x = Math.floor(x);
  y = Math.floor(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return out;
  const at = (y * w + x) * 4;
  const r0 = pixels[at]!,
    g0 = pixels[at + 1]!,
    b0 = pixels[at + 2]!,
    a0 = pixels[at + 3]!;
  const like = (i: number) => {
    const o = i * 4;
    return (
      Math.abs(pixels[o]! - r0) <= tolerance &&
      Math.abs(pixels[o + 1]! - g0) <= tolerance &&
      Math.abs(pixels[o + 2]! - b0) <= tolerance &&
      Math.abs(pixels[o + 3]! - a0) <= tolerance
    );
  };
  const hit = new Uint8Array(w * h);
  if (!contiguous) {
    for (let i = 0; i < w * h; i++) if (like(i)) hit[i] = 1;
  } else {
    // Scanline fill: a run along a row, then the rows above and below it.
    const stack: Array<number> = [x, y];
    while (stack.length > 0) {
      const sy = stack.pop()!;
      const sx = stack.pop()!;
      const row = sy * w;
      if (hit[row + sx] || !like(row + sx)) continue;
      let left = sx;
      while (left > 0 && !hit[row + left - 1] && like(row + left - 1)) left--;
      let right = sx;
      while (right < w - 1 && !hit[row + right + 1] && like(row + right + 1)) right++;
      for (let i = left; i <= right; i++) hit[row + i] = 1;
      for (const ny of [sy - 1, sy + 1]) {
        if (ny < 0 || ny >= h) continue;
        const nrow = ny * w;
        let inRun = false;
        for (let i = left; i <= right; i++) {
          const open = !hit[nrow + i] && like(nrow + i);
          if (open && !inRun) stack.push(i, ny);
          inRun = open;
        }
      }
    }
  }
  for (let yy = 0; yy < h; yy++) {
    const py = yy + oy;
    if (py < 0 || py >= size.h) continue;
    for (let xx = 0; xx < w; xx++) {
      const px = xx + ox;
      if (px < 0 || px >= size.w) continue;
      const i = yy * w + xx;
      if (!hit[i]) continue;
      // An edge pixel is partly in: as much as its neighbours are.
      let n = 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const ax = xx + dx,
          ay = yy + dy;
        if (ax >= 0 && ay >= 0 && ax < w && ay < h && hit[ay * w + ax]) n++;
      }
      out[py * size.w + px] = n === 4 ? 255 : 128 + n * 32;
    }
  }
  return out;
}

/** The inside of a closed path (picture pixels), its edge partly in, four rows to a pixel. */
export function lasso(
  points: ReadonlyArray<{ readonly x: number; readonly y: number }>,
  size: Size,
): Uint8Array {
  const out = new Uint8Array(size.w * size.h);
  if (points.length < 3) return out;
  const cover = new Float32Array(size.w);
  let y0 = Infinity,
    y1 = -Infinity;
  for (const p of points) {
    y0 = Math.min(y0, p.y);
    y1 = Math.max(y1, p.y);
  }
  const from = Math.max(0, Math.floor(y0)),
    to = Math.min(size.h - 1, Math.ceil(y1));
  const SUB = 4;
  const xs: Array<number> = [];
  for (let y = from; y <= to; y++) {
    cover.fill(0);
    let any = false;
    for (let s = 0; s < SUB; s++) {
      const sy = y + (s + 0.5) / SUB;
      xs.length = 0;
      for (let i = 0; i < points.length; i++) {
        const a = points[i]!,
          b = points[(i + 1) % points.length]!;
        if ((a.y <= sy && b.y > sy) || (b.y <= sy && a.y > sy))
          xs.push(a.x + ((sy - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const l = Math.max(0, xs[k]!),
          r = Math.min(size.w, xs[k + 1]!);
        if (r <= l) continue;
        any = true;
        const li = Math.floor(l),
          ri = Math.floor(r);
        if (li === ri) cover[li] = cover[li]! + (r - l) / SUB;
        else {
          cover[li] = cover[li]! + (li + 1 - l) / SUB;
          for (let i = li + 1; i < ri; i++) cover[i] = cover[i]! + 1 / SUB;
          if (ri < size.w) cover[ri] = cover[ri]! + (r - ri) / SUB;
        }
      }
    }
    if (!any) continue;
    const row = y * size.w;
    for (let x = 0; x < size.w; x++) out[row + x] = Math.round(Math.min(1, cover[x]!) * 255);
  }
  return out;
}

/** Softens the selection's edge over `radius` pixels: three box blurs, a Gaussian's likeness. */
export function feather(mask: Uint8Array, size: Size, radius: number): Uint8Array {
  if (radius <= 0) return mask.slice();
  const { w, h } = size;
  // Three boxes of this width give a Gaussian with sigma = radius / 2.
  const sigma = radius / 2;
  const box = Math.max(1, Math.round(Math.sqrt((12 * sigma * sigma) / 3 + 1)));
  const half = box >> 1;
  let a = Float32Array.from(mask);
  let b = new Float32Array(w * h);
  const pass = (src: Float32Array, dst: Float32Array, horizontal: boolean) => {
    const lines = horizontal ? h : w,
      len = horizontal ? w : h,
      step = horizontal ? 1 : w;
    for (let l = 0; l < lines; l++) {
      const base = horizontal ? l * w : l;
      let sum = 0;
      for (let i = -half; i <= half; i++)
        sum += src[base + Math.min(len - 1, Math.max(0, i)) * step]!;
      for (let i = 0; i < len; i++) {
        dst[base + i * step] = sum / (2 * half + 1);
        const add = Math.min(len - 1, i + half + 1),
          drop = Math.max(0, i - half);
        sum += src[base + add * step]! - src[base + drop * step]!;
      }
    }
  };
  for (let k = 0; k < 3; k++) {
    pass(a, b, true);
    pass(b, a, false);
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(a[i]!);
  void b;
  b = a;
  return out;
}

/** A new selection met with the one there is. */
export function combine(was: Uint8Array | null, next: Uint8Array, op: SelectOp): Uint8Array {
  if (op === "replace" || was === null)
    return op === "subtract" ? new Uint8Array(next.length) : next;
  const out = new Uint8Array(next.length);
  for (let i = 0; i < out.length; i++) {
    const a = was[i]!,
      b = next[i]!;
    out[i] =
      op === "add"
        ? Math.max(a, b)
        : op === "subtract"
          ? Math.round((a * (255 - b)) / 255)
          : Math.round((a * b) / 255);
  }
  return out;
}

/** A layer-sized mask standing at (`ox`, `oy`), as a mask the picture's size. */
export function place(
  mask: Uint8Array,
  layer: Size,
  ox: number,
  oy: number,
  size: Size,
): Uint8Array {
  if (ox === 0 && oy === 0 && layer.w === size.w && layer.h === size.h) return mask;
  const out = new Uint8Array(size.w * size.h);
  for (let y = 0; y < layer.h; y++) {
    const py = y + oy;
    if (py < 0 || py >= size.h) continue;
    for (let x = 0; x < layer.w; x++) {
      const px = x + ox;
      if (px >= 0 && px < size.w) out[py * size.w + px] = mask[y * layer.w + x]!;
    }
  }
  return out;
}

/** Everything that was out is in, and back. */
export function invertSelection(mask: Uint8Array): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < out.length; i++) out[i] = 255 - mask[i]!;
  return out;
}
