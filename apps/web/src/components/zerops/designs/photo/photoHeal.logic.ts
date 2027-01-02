/**
 * Healing: the place a stroke covered takes its texture from a source (chosen, or found nearby)
 * and its light and colour from its own edge, by a seamless blend: the source plus a membrane that
 * is smooth inside and meets the difference between the place and the source all along its edge
 * (a Laplace equation, solved by relaxation from a coarse start).
 *
 * The found source is the offset, near the place, whose ring of pixels around it looks most like
 * the place's own ring, colours and their gradients both, so an edge running through the place is
 * continued from a stretch of the same edge rather than smeared. Pure; it runs in a worker.
 */

export interface HealInput {
  /** The region around the place, straight RGBA. */
  readonly pixels: Uint8Array;
  readonly w: number;
  readonly h: number;
  /** The place to heal, 0…255 a pixel (its soft edge is kept as a soft edge). */
  readonly mask: Uint8Array;
  /** Where to take from, as an offset; none: found. */
  readonly source?: { readonly dx: number; readonly dy: number };
}

export interface HealOutput {
  readonly pixels: Uint8Array;
  readonly source: { readonly dx: number; readonly dy: number };
}

/** How far around the place a found source may lie, in the place's own radius. */
const SEARCH_FROM = 1.1;
const SEARCH_TO = 4;
/** More fine detail inside the place than in its ring, by this much, is a blemish of its own. */
const SHARP = 5;
/** Detail against the light (its square summed over three colours) under which a ground is smooth. */
const SMOOTH = 0.002;
/** How strictly a ring pixel's hue must match for its texture to count (a power of the match). */
const STRICT = 7;
/** How far (a share of the tip) a textured pixel looks for smooth ground to read the blemish from. */
const REACH = 20;
/** Coarse light changing by this much (against itself) across a blur's width is an edge. */
const EDGE = 0.12;
/** How much a textured pixel's own reading of the shade counts against a smooth one's. */
const TEXTURED_SAY = 0.2;
/** A fitted shade whose samples stray from it by more than this share of its depth is no dust. */
const MISFIT = 0.35;
/** How much more (of the light) the fitted shade may lift than the hue reading does. */
const LIFT_MARGIN = 0.03;
/** A place with more than this share of a colour its ring has nowhere holds a thing, not dust. */
const STRANGE = 0.05;
/** What a source loses for holding such colours itself: all of it, this many times over. */
const STRANGE_COST = 40;
/** The share of the place that must be smooth ground, off any edge, to fit one shade from it. */
const READ_SHADE = 0.15;
/** How far apart two hues (red and green shares of the light) may be to be the same stuff. */
const HUE_SPREAD = 0.0004;
/** And this far apart from everything round the place, a hue is of another thing. */
const STRANGE_HUE = 4 * HUE_SPREAD;

export function heal({ pixels, w, h, mask, source }: HealInput): HealOutput {
  const n = w * h;
  const hole = new Uint8Array(n);
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let i = 0; i < n; i++)
    if (mask[i]! > 0) {
      hole[i] = 1;
      const x = i % w,
        y = (i / w) | 0;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  if (x1 < 0) return { pixels: pixels.slice(), source: source ?? { dx: 0, dy: 0 } };
  // The ring: pixels just outside the place, three deep.
  const ring: Array<number> = [];
  for (let y = Math.max(0, y0 - 3); y <= Math.min(h - 1, y1 + 3); y++)
    for (let x = Math.max(0, x0 - 3); x <= Math.min(w - 1, x1 + 3); x++) {
      const i = y * w + x;
      if (hole[i]) continue;
      let near = false;
      for (let dy = -3; dy <= 3 && !near; dy++)
        for (let dx = -3; dx <= 3 && !near; dx++) {
          const xx = x + dx,
            yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h && hole[yy * w + xx]) near = true;
        }
      if (near) ring.push(i);
    }
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++)
    lum[i] = 0.299 * pixels[i * 4]! + 0.587 * pixels[i * 4 + 1]! + 0.114 * pixels[i * 4 + 2]!;
  const inside = (x: number, y: number) => x >= 1 && y >= 1 && x < w - 1 && y < h - 1;
  // A source offset must keep the whole place and its ring inside the region and off the place.
  const fits = (dx: number, dy: number) => {
    if (!inside(x0 - 3 + dx, y0 - 3 + dy) || !inside(x1 + 3 + dx, y1 + 3 + dy)) return false;
    for (let y = y0; y <= y1; y += 2)
      for (let x = x0; x <= x1; x += 2)
        if (hole[y * w + x] && hole[(y + dy) * w + x + dx]) return false;
    return true;
  };
  const strange = strangeTo(pixels, w, h, hole, { x0, y0, x1, y1 });
  // How alike two stretches are in one reading (a colour, a gradient), as the mean square of their
  // difference, with the source's own texture not held against it: a plain patch is no closer to
  // rough ground than other rough ground is, and is further by all the texture it lacks.
  const readings = [0, 1, 2, 3, 4].map((f) => {
    const read =
      f < 3
        ? (i: number) => pixels[i * 4 + f]!
        : f === 3
          ? (i: number) => Math.SQRT2 * (lum[i + 1]! - lum[i - 1]!)
          : (i: number) => Math.SQRT2 * (lum[i + w]! - lum[i - w]!);
    return { read, varies: spreadOf(ring, 0, read) };
  });
  const score = (dx: number, dy: number) => {
    let s = 0;
    const o = dy * w + dx;
    for (const { read, varies } of readings) {
      let apart = 0;
      for (const i of ring) apart += (read(i) - read(i + o)) ** 2;
      const there = spreadOf(ring, o, read);
      s += apart / Math.max(1, ring.length) - there + Math.abs(varies - there);
    }
    // Whatever stands there that is not of this ground would be brought along.
    return s + STRANGE_COST * 255 * strange.share(dx, dy);
  };
  // A soft blemish (dust, a smudge, a shadow) leaves the texture under it: only its light is
  // put right, and nothing is brought in from elsewhere.
  // (Dust keeps the hue under it: a hue the ring has nowhere is a thing of its own, a barrel on
  // snow, and needs the ground brought in.)
  if (!source && strange.share(0, 0) <= STRANGE) {
    const soft = lightOnly(pixels, w, h, mask, hole, { x0, y0, x1, y1 });
    if (soft) return { pixels: soft, source: { dx: 0, dy: 0 } };
  }
  let pick = source;
  if (!pick) {
    const r = Math.max(4, Math.max(x1 - x0, y1 - y0) / 2 + 1);
    let best = Infinity;
    let at = { dx: 0, dy: 0 };
    for (let k = 0; k <= 8; k++) {
      const dist = r * (SEARCH_FROM + ((SEARCH_TO - SEARCH_FROM) * k) / 8);
      const steps = Math.max(16, Math.round((2 * Math.PI * dist) / Math.max(2, r / 3)));
      for (let a = 0; a < steps; a++) {
        const dx = Math.round(dist * Math.cos((2 * Math.PI * a) / steps));
        const dy = Math.round(dist * Math.sin((2 * Math.PI * a) / steps));
        if (!fits(dx, dy)) continue;
        const s = score(dx, dy);
        if (s < best) {
          best = s;
          at = { dx, dy };
        }
      }
    }
    // Then pixel by pixel around the best one.
    for (
      let step = Math.max(1, Math.round(r / 6));
      step >= 1;
      step = step === 1 ? 0 : Math.max(1, step >> 1)
    ) {
      let moved = true;
      while (moved) {
        moved = false;
        for (const [ex, ey] of [
          [step, 0],
          [-step, 0],
          [0, step],
          [0, -step],
        ] as const) {
          const dx = at.dx + ex,
            dy = at.dy + ey;
          if (!fits(dx, dy)) continue;
          const s = score(dx, dy);
          if (s < best) {
            best = s;
            at = { dx, dy };
            moved = true;
          }
        }
      }
    }
    pick = at;
  }
  const { dx, dy } = pick;
  const o = dy * w + dx;
  // The membrane, per channel: zero-free boundary = place − source on the ring's first pixel.
  // The membrane's box: the place and four pixels round it, so every grid it is solved on has an edge.
  const bx = Math.max(0, x0 - 4),
    by = Math.max(0, y0 - 4);
  const bw = Math.min(w, x1 + 5) - bx,
    bh = Math.min(h, y1 + 5) - by;
  const out = pixels.slice();
  const cell = (x: number, y: number) => (y - by) * bw + (x - bx);
  const free = new Uint8Array(bw * bh);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) if (hole[y * w + x]) free[cell(x, y)] = 1;
  for (let c = 0; c < 3; c++) {
    const m = new Float32Array(bw * bh);
    let sum = 0,
      count = 0;
    for (let y = by; y < by + bh; y++)
      for (let x = bx; x < bx + bw; x++) {
        const i = y * w + x;
        if (free[cell(x, y)]) continue;
        const v = pixels[i * 4 + c]! - pixels[(i + o) * 4 + c]!;
        m[cell(x, y)] = v;
        sum += v;
        count++;
      }
    const mean = count ? sum / count : 0;
    for (let k = 0; k < m.length; k++) if (free[k]) m[k] = mean;
    relax(m, free, bw, bh);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * w + x;
        if (!hole[i]) continue;
        const healed = pixels[(i + o) * 4 + c]! + m[cell(x, y)]!;
        const a = mask[i]! / 255;
        out[i * 4 + c] = Math.max(
          0,
          Math.min(255, Math.round(pixels[i * 4 + c]! * (1 - a) + healed * a)),
        );
      }
  }
  return { pixels: out, source: pick };
}

/** How much a reading varies over the ring moved by `o` (its variance). */
function spreadOf(ring: ReadonlyArray<number>, o: number, read: (i: number) => number): number {
  let sum = 0,
    square = 0;
  for (const i of ring) {
    const v = read(i + o);
    sum += v;
    square += v * v;
  }
  const n = Math.max(1, ring.length);
  return square / n - (sum / n) ** 2;
}

/**
 * Where the region holds a hue the place's ring has nowhere, read on a coarse grid (each cell its
 * mean colour, so grain is not read as hue); and the share of such cells under the place, moved.
 */
function strangeTo(
  pixels: Uint8Array,
  w: number,
  h: number,
  hole: Uint8Array,
  box: { x0: number; y0: number; x1: number; y1: number },
): { readonly share: (dx: number, dy: number) => number } {
  const side = Math.max(2, Math.round((Math.max(box.x1 - box.x0, box.y1 - box.y0) + 1) / 24));
  const gw = Math.ceil(w / side),
    gh = Math.ceil(h / side);
  const hue = new Float32Array(gw * gh * 2),
    inPlace = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++)
    for (let gx = 0; gx < gw; gx++) {
      let r = 1,
        g = 1,
        b = 1,
        held = 0,
        n = 0;
      for (let y = gy * side; y < Math.min(h, (gy + 1) * side); y++)
        for (let x = gx * side; x < Math.min(w, (gx + 1) * side); x++) {
          const i = y * w + x;
          r += pixels[i * 4]!;
          g += pixels[i * 4 + 1]!;
          b += pixels[i * 4 + 2]!;
          held += hole[i]!;
          n++;
        }
      const c = gy * gw + gx;
      hue[c * 2] = r / (r + g + b);
      hue[c * 2 + 1] = g / (r + g + b);
      // Wholly in the place, partly, or not at all.
      inPlace[c] = held === n ? 2 : held > 0 ? 1 : 0;
    }
  const ring: Array<number> = [],
    place: Array<number> = [];
  for (let gy = 0; gy < gh; gy++)
    for (let gx = 0; gx < gw; gx++) {
      const c = gy * gw + gx;
      if (inPlace[c] === 2) place.push(c);
      if (inPlace[c] !== 0) continue;
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++)
        for (let dx = -2; dx <= 2 && !near; dx++) {
          const x = gx + dx,
            y = gy + dy;
          near = x >= 0 && y >= 0 && x < gw && y < gh && inPlace[y * gw + x] !== 0;
        }
      if (near) ring.push(c);
    }
  const strange = new Uint8Array(gw * gh);
  for (let c = 0; c < gw * gh; c++)
    strange[c] = ring.some(
      (q) =>
        (hue[c * 2]! - hue[q * 2]!) ** 2 + (hue[c * 2 + 1]! - hue[q * 2 + 1]!) ** 2 < STRANGE_HUE,
    )
      ? 0
      : 1;
  return {
    share: (dx, dy) => {
      if (ring.length === 0 || place.length === 0) return 0;
      const gx = Math.round(dx / side),
        gy = Math.round(dy / side);
      let n = 0;
      for (const c of place) {
        const x = (c % gw) + gx,
          y = ((c / gw) | 0) + gy;
        if (x >= 0 && y >= 0 && x < gw && y < gh) n += strange[y * gw + x]!;
      }
      return n / place.length;
    },
  };
}

/**
 * A soft blemish taken out, the place's own texture kept. Dust and smudges take light from all
 * three colours alike, so a pixel keeps its hue under them, and only its coarse light is wrong: that
 * is read from ring pixels of the same hue, and the pixel's own fine detail stays on top. On a plain
 * sky this fills the place from its ring with the sky's own grain; on bark it keeps the bark. Null
 * when the place holds fine detail its ring has not (a crumb, a hair): that needs texture from
 * elsewhere.
 */
function lightOnly(
  pixels: Uint8Array,
  w: number,
  h: number,
  mask: Uint8Array,
  hole: Uint8Array,
  box: { x0: number; y0: number; x1: number; y1: number },
): Uint8Array | null {
  const size = Math.max(box.x1 - box.x0, box.y1 - box.y0) + 1;
  const r = Math.max(2, Math.round(size / 16));
  const bx = Math.max(0, box.x0 - 3 * r),
    by = Math.max(0, box.y0 - 3 * r);
  const bw = Math.min(w, box.x1 + 3 * r + 1) - bx,
    bh = Math.min(h, box.y1 + 3 * r + 1) - by;
  const at = (x: number, y: number) => (by + y) * w + bx + x;
  const blurred = [0, 1, 2].map((c) => {
    const v = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) v[y * bw + x] = pixels[at(x, y) * 4 + c]!;
    return boxBlur(boxBlur(v, bw, bh, r), bw, bh, r);
  });
  // The finest detail only (the grain): what a blur of one pixel takes out.
  const fineBlur = [0, 1, 2].map((c) => {
    const v = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) v[y * bw + x] = pixels[at(x, y) * 4 + c]!;
    return boxBlur(boxBlur(v, bw, bh, 1), bw, bh, 1);
  });
  // Fine detail (what the blur took out) inside the place and outside it.
  let fineIn = 0,
    nIn = 0,
    fineOut = 0,
    nOut = 0;
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const i = at(x, y),
        k = y * bw + x;
      let f = 0;
      for (let c = 0; c < 3; c++) f += (pixels[i * 4 + c]! - blurred[c]![k]!) ** 2;
      if (hole[i]) {
        fineIn += f;
        nIn++;
      } else {
        fineOut += f;
        nOut++;
      }
    }
  if (fineIn / Math.max(1, nIn) > SHARP * (fineOut / Math.max(1, nOut)) + 25) return null;
  // Light and hue of the blurred picture; the ring: pixels outside the place, close to it.
  const light = new Float32Array(bw * bh),
    hue = new Float32Array(bw * bh * 2);
  for (let k = 0; k < bw * bh; k++) {
    const s = blurred[0]![k]! + blurred[1]![k]! + blurred[2]![k]! + 3;
    light[k] = s;
    hue[k * 2] = (blurred[0]![k]! + 1) / s;
    hue[k * 2 + 1] = (blurred[1]![k]! + 1) / s;
  }
  const ring: Array<number> = [];
  for (let y = 0; y < bh; y += 2)
    for (let x = 0; x < bw; x += 2) {
      if (hole[at(x, y)]) continue;
      let near = false;
      for (let d = 2; d <= 2 * r && !near; d += 2)
        for (const [ex, ey] of [
          [d, 0],
          [-d, 0],
          [0, d],
          [0, -d],
        ] as const) {
          const xx = x + ex,
            yy = y + ey;
          if (xx >= 0 && yy >= 0 && xx < bw && yy < bh && hole[at(xx, yy)]) near = true;
        }
      if (near) ring.push(y * bw + x);
    }
  if (ring.length === 0) return null;
  // How much texture each ring pixel stands in: detail between the finest grain (a sensor's noise,
  // which a plain sky has too) and the coarse light.
  const grain = new Float32Array(bw * bh);
  for (const j of ring) {
    let f = 0;
    for (let c = 0; c < 3; c++) f += (fineBlur[c]![j]! - blurred[c]![j]!) ** 2;
    // Against the light it stands in: dark bark is as textured as light bark.
    grain[j] = f / (light[j]! / 3 + 8) ** 2;
  }
  // Two ways, mixed by the ground round each pixel (its own hue's ring pixels):
  // - textured ground (bark, needles): the place's own shading and texture stay; it is divided by
  //   how much light it lost (the light it has over the light its hue has round it, smoothed, only
  //   ever darkening);
  // - smooth ground (a sky, a wall): filled from the ring, the coarse light and colour carried
  //   across from the near pixels of its hue (sky from sky beside a branch, a sky's run from light
  //   to dark), with the place's own finest grain on top so it is no smooth patch.
  // Worked out on a grid of every `step` pixels (the coarse light is smooth), then brought to each
  // pixel from its four grid points, each weighed by how alike its hue is (the edge of a branch
  // stays where it is).
  const step = Math.max(1, Math.round(size / 48));
  const gw = Math.ceil(bw / step) + 1,
    gh = Math.ceil(bh / step) + 1;
  const gDim = new Float32Array(gw * gh).fill(1),
    gFill = new Float32Array(gw * gh * 3),
    gTex = new Float32Array(gw * gh).fill(1),
    gHue = new Float32Array(gw * gh * 2),
    gUsed = new Uint8Array(gw * gh),
    gLow = new Float32Array(gw * gh),
    gHigh = new Float32Array(gw * gh);
  const reach2 = (size / 2) ** 2;
  for (let gy = 0; gy < gh; gy++)
    for (let gx = 0; gx < gw; gx++) {
      const x = Math.min(bw - 1, gx * step),
        y = Math.min(bh - 1, gy * step);
      // Only grid points next to the place are needed.
      let wanted = false;
      for (let dy = -step; dy <= step && !wanted; dy += step)
        for (let dx = -step; dx <= step && !wanted; dx += step) {
          const xx = Math.min(bw - 1, Math.max(0, x + dx)),
            yy = Math.min(bh - 1, Math.max(0, y + dy));
          if (hole[at(xx, yy)]) wanted = true;
        }
      if (!wanted) continue;
      const k = y * bw + x,
        g = gy * gw + gx;
      gUsed[g] = 1;
      gHue[g * 2] = hue[k * 2]!;
      gHue[g * 2 + 1] = hue[k * 2 + 1]!;
      let lit = 0,
        litWeight = 0,
        wr = 0,
        wg = 0,
        wb = 0,
        wt = 0,
        wtWeight = 0,
        near = 0,
        lo = Infinity,
        hi = 0;
      for (const j of ring) {
        const dr = hue[k * 2]! - hue[j * 2]!,
          dg = hue[k * 2 + 1]! - hue[j * 2 + 1]!;
        const same = Math.exp(-(dr * dr + dg * dg) / HUE_SPREAD);
        const jx = j % bw,
          jy = (j / bw) | 0;
        const d2 = (jx - x) ** 2 + (jy - y) ** 2;
        const wide = same * Math.exp(-d2 / reach2);
        lit += wide * light[j]!;
        litWeight += wide;
        const close = same / ((d2 + 1) * Math.sqrt(d2 + 1));
        wr += close * blurred[0]![j]!;
        wg += close * blurred[1]![j]!;
        wb += close * blurred[2]![j]!;
        // Texture is read from ring pixels of the very same hue: an edge between two grounds has a
        // hue between them and is all detail, which neither ground has.
        const strict = close * same ** STRICT;
        if (same ** STRICT > 0.5) {
          const own = fineBlur[0]![j]! + fineBlur[1]![j]! + fineBlur[2]![j]! + 3;
          lo = Math.min(lo, own);
          hi = Math.max(hi, own);
        }
        wt += strict * grain[j]!;
        wtWeight += strict;
        near += close;
      }
      if (litWeight > 1e-6) gDim[g] = Math.min(1, light[k]! / (lit / litWeight));
      if (hi > 0) {
        gLow[g] = lo;
        gHigh[g] = hi;
      }
      if (near > 0) {
        gFill[g * 3] = wr / near;
        gFill[g * 3 + 1] = wg / near;
        gFill[g * 3 + 2] = wb / near;
        gTex[g] = wtWeight > 0 ? Math.min(1, Math.max(0, (wt / wtWeight - SMOOTH) / SMOOTH)) : 1;
      }
    }
  const dim = new Float32Array(bw * bh).fill(1);
  const fill = new Float32Array(bw * bh * 3);
  const textured = new Float32Array(bw * bh);
  // The lightest and darkest of each pixel's own ground in the ring: nothing healed goes past them.
  const groundLow = new Float32Array(bw * bh),
    groundHigh = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const k = y * bw + x;
      if (!hole[at(x, y)]) continue;
      const fx = x / step,
        fy = y / step;
      const x0 = Math.floor(fx),
        y0 = Math.floor(fy);
      let bestHue = 0;
      let sd = 0,
        sr = 0,
        sg = 0,
        sb = 0,
        st = 0,
        sw = 0;
      for (const [cx, cy, wx] of [
        [x0, y0, (1 - (fx - x0)) * (1 - (fy - y0))],
        [x0 + 1, y0, (fx - x0) * (1 - (fy - y0))],
        [x0, y0 + 1, (1 - (fx - x0)) * (fy - y0)],
        [x0 + 1, y0 + 1, (fx - x0) * (fy - y0)],
      ] as const) {
        if (cx >= gw || cy >= gh) continue;
        const g = cy * gw + cx;
        if (!gUsed[g]) continue;
        const dr = hue[k * 2]! - gHue[g * 2]!,
          dg = hue[k * 2 + 1]! - gHue[g * 2 + 1]!;
        const wgt = (wx + 1e-4) * Math.exp(-(dr * dr + dg * dg) / HUE_SPREAD);
        if (gHigh[g]! > 0 && wgt > bestHue) {
          bestHue = wgt;
          groundLow[k] = gLow[g]!;
          groundHigh[k] = gHigh[g]!;
        }
        sd += wgt * gDim[g]!;
        sr += wgt * gFill[g * 3]!;
        sg += wgt * gFill[g * 3 + 1]!;
        sb += wgt * gFill[g * 3 + 2]!;
        st += wgt * gTex[g]!;
        sw += wgt;
      }
      if (sw <= 1e-9) {
        dim[k] = 1;
        textured[k] = 1;
        continue;
      }
      dim[k] = sd / sw;
      fill[k * 3] = sr / sw;
      fill[k * 3 + 1] = sg / sw;
      fill[k * 3 + 2] = sb / sw;
      textured[k] = st / sw;
    }
  // The blemish is one smooth field over every ground; where the ground is smooth it is read
  // truly, where it is textured the place's own shading would pass for it (a darker inside of a
  // branch is no dust). So a textured pixel takes the blemish of the smooth ground nearby, where
  // there is some, and its own only where there is none.
  const own = boxBlur(boxBlur(dim, bw, bh, 2 * r), bw, bh, 2 * r);
  const sure = new Float32Array(bw * bh),
    sureDim = new Float32Array(bw * bh);
  for (let k = 0; k < bw * bh; k++) {
    if (!hole[at(k % bw, (k / bw) | 0)]) continue;
    sure[k] = 1 - textured[k]!;
    sureDim[k] = sure[k]! * dim[k]!;
  }
  const reachOf = Math.max(2, Math.round(size / REACH));
  const spreadSure = boxBlur(boxBlur(sure, bw, bh, reachOf), bw, bh, reachOf),
    spreadDim = boxBlur(boxBlur(sureDim, bw, bh, reachOf), bw, bh, reachOf);
  const smooth = new Float32Array(bw * bh);
  for (let k = 0; k < bw * bh; k++) {
    const trust = Math.min(1, spreadSure[k]! * 4);
    const fromSmooth = spreadSure[k]! > 1e-4 ? spreadDim[k]! / spreadSure[k]! : 1;
    smooth[k] = fromSmooth * trust + own[k]! * (1 - trust);
  }
  // Two ways, because each fails where the other holds. Reading the shade pixel by pixel from
  // ring pixels of like hue is right on textured ground with no smooth ground to read a shade from
  // (bark, needles), but at an edge a pixel is half one ground and half the other and is divided
  // by the wrong thing (dots along an arm, a glow on sky beside bark). Dust is one smooth shade over
  // the whole place: where enough of the place is smooth ground off any edge, that one shade is
  // fitted from it and every pixel lifted by it, edges and bark alike. One question decides.
  const edgeAt = (x: number, y: number) => {
    const xl = Math.max(0, x - r),
      xr = Math.min(bw - 1, x + r),
      yu = Math.max(0, y - r),
      yd = Math.min(bh - 1, y + r);
    return (
      (Math.abs(light[y * bw + xr]! - light[y * bw + xl]!) +
        Math.abs(light[yd * bw + x]! - light[yu * bw + x]!)) /
        (light[y * bw + x]! + 3) >=
      EDGE
    );
  };
  const shade = shadeOfPlace();
  const out = pixels.slice();
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const k = y * bw + x,
        i = at(x, y);
      if (!hole[i]) continue;
      // The fitted shade lifts no more than the hue reading does, and a little: soft structure of
      // the ground inside the place (a wave's darker side) is not taken for dust.
      const f = Math.max(
        0.2,
        Math.min(1, shade ? Math.max(shade(x, y), smooth[k]! - LIFT_MARGIN) : smooth[k]!),
      );
      // With one shade fitted, every pixel is lifted by it; the fill stays only where the hue
      // reading leaves smooth ground to it.
      // At an edge a pixel is half one ground, half the other: a fill from ring pixels of a hue
      // between them comes out as a dot, so there it is only lifted.
      const t = shade || edgeAt(x, y) ? 1 : textured[k]!;
      const gain = Math.min(
        1.6,
        Math.max(1, (fill[k * 3]! + fill[k * 3 + 1]! + fill[k * 3 + 2]! + 3) / light[k]!),
      );
      const a = mask[i]! / 255;
      const right = [0, 1, 2].map((c) => {
        const was = pixels[i * 4 + c]!;
        const filled = fill[k * 3 + c]! + (was - fineBlur[c]![k]!) * gain;
        return filled * (1 - t) + (was / f) * t;
      });
      // The heal takes no pixel past its own ground in the ring (no glow, no dot); a pixel already
      // past it (a needle's highlight) keeps what it had.
      const lit = right[0]! + right[1]! + right[2]! + 3;
      const was = pixels[i * 4]! + pixels[i * 4 + 1]! + pixels[i * 4 + 2]! + 3;
      const lo = Math.min(groundLow[k]!, was),
        hi = groundHigh[k]! > 0 ? Math.max(groundHigh[k]!, was) : 0;
      const keep = hi > 0 && lit > hi ? hi / lit : lo > 0 && lit < lo ? lo / lit : 1;
      for (let c = 0; c < 3; c++) {
        const was = pixels[i * 4 + c]!;
        const v = (right[c]! + 1) * keep - 1;
        out[i * 4 + c] = Math.max(0, Math.min(255, Math.round(was * (1 - a) + v * a)));
      }
    }
  return out;

  /**
   * The one question: is enough of the place smooth ground, off any edge, to read one shade from
   * (and not all of it, which the fill takes)? Then that shade, fitted; else null: the hue reading.
   */
  function shadeOfPlace(): ((x: number, y: number) => number) | null {
    const samples: Array<{ x: number; y: number; s: number; w: number }> = [];
    let smoothOff = 0,
      smoothAll = 0,
      count = 0;
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) {
        const k = y * bw + x;
        if (!hole[at(x, y)]) continue;
        count++;
        const isSmooth = textured[k]! < 0.2;
        if (isSmooth) smoothAll++;
        const edge = edgeAt(x, y);
        if (isSmooth && !edge) smoothOff++;
        if (edge || (x % step) + (y % step) !== 0) continue;
        if (isSmooth)
          samples.push({
            x,
            y,
            s: Math.min(1, light[k]! / (fill[k * 3]! + fill[k * 3 + 1]! + fill[k * 3 + 2]! + 3)),
            w: 1,
          });
        else samples.push({ x, y, s: dim[k]!, w: TEXTURED_SAY });
      }
    if (smoothAll >= 0.97 * count || smoothOff < READ_SHADE * count) return null;
    for (const j of ring)
      if ((j % bw) % (2 * step) === 0 && ((j / bw) | 0) % (2 * step) === 0)
        samples.push({ x: j % bw, y: (j / bw) | 0, s: 1, w: 1 });
    return fitShade(samples);
  }
}

/**
 * One soft shade fitted to samples of how much light is left (1: none taken): 1 − depth · a
 * Gaussian ellipse (middle, the three numbers of its shape). Started from the samples' moments,
 * then refined by Gauss–Newton, samples far off the fit left out on the way. Null when the shade
 * explains the samples badly: then it is no dust.
 */
function fitShade(
  samples: ReadonlyArray<{
    readonly x: number;
    readonly y: number;
    readonly s: number;
    readonly w: number;
  }>,
): ((x: number, y: number) => number) | null {
  if (samples.length < 12) return null;
  let sw = 0,
    mx = 0,
    my = 0;
  for (const p of samples) {
    const w = Math.max(0, 1 - p.s) * p.w;
    sw += w;
    mx += w * p.x;
    my += w * p.y;
  }
  if (sw <= 1e-6) return () => 1;
  mx /= sw;
  my /= sw;
  let cxx = 0,
    cxy = 0,
    cyy = 0,
    deepest = 0;
  for (const p of samples) {
    const w = Math.max(0, 1 - p.s) * p.w;
    cxx += w * (p.x - mx) ** 2;
    cxy += w * (p.x - mx) * (p.y - my);
    cyy += w * (p.y - my) ** 2;
    if (p.w >= 1) deepest = Math.max(deepest, 1 - p.s);
  }
  cxx = Math.max(1, cxx / sw);
  cyy = Math.max(1, cyy / sw);
  cxy /= sw;
  // The shape as the inverse covariance (a, b, c): exp(-(a dx² + 2b dx dy + c dy²) / 2).
  const det = cxx * cyy - cxy * cxy;
  let q = [mx, my, cyy / det, -cxy / det, cxx / det, deepest || 0.1];
  const model = (v: ReadonlyArray<number>, x: number, y: number) => {
    const dx = x - v[0]!,
      dy = y - v[1]!;
    const e = v[2]! * dx * dx + 2 * v[3]! * dx * dy + v[4]! * dy * dy;
    return 1 - v[5]! * Math.exp(-e / 2);
  };
  let kept = samples.slice();
  for (let round = 0; round < 3; round++) {
    for (let it = 0; it < 12; it++) {
      // Gauss–Newton on six numbers, by finite differences.
      const n = 6;
      const jtj = new Float64Array(n * n),
        jtr = new Float64Array(n);
      for (const p of kept) {
        const r0 = p.s - model(q, p.x, p.y);
        const g = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          const hstep = i < 2 ? 0.5 : i < 5 ? Math.abs(q[i]!) * 0.01 + 1e-6 : 0.005;
          const v = q.slice();
          v[i]! += hstep;
          g[i] = (model(v, p.x, p.y) - model(q, p.x, p.y)) / hstep;
        }
        for (let i = 0; i < n; i++) {
          jtr[i]! += p.w * g[i]! * r0;
          for (let j = 0; j < n; j++) jtj[i * n + j]! += p.w * g[i]! * g[j]!;
        }
      }
      for (let i = 0; i < n; i++) jtj[i * n + i]! *= 1.01 + 1e-9;
      const d = solve(jtj, jtr, n);
      if (!d) break;
      const next = q.map((v, i) => v + d[i]!);
      // The shape must stay an ellipse, the depth a darkening.
      if (next[2]! <= 0 || next[4]! <= 0 || next[2]! * next[4]! <= next[3]! ** 2) break;
      next[5] = Math.min(0.9, Math.max(0, next[5]!));
      q = next;
    }
    // Samples far off the fit (an edge's last pixels, a speck) are left out, and it is fitted again.
    const off = kept.map((p) => Math.abs(p.s - model(q, p.x, p.y)));
    const sorted = off.slice().sort((x, y) => x - y);
    const mad = sorted[Math.floor(sorted.length / 2)]! * 1.4826 + 1e-4;
    kept = kept.filter((_, i) => off[i]! <= 3 * mad);
    if (kept.length < 12) return null;
  }
  const depth = q[5]!;
  if (depth < 0.01) return () => 1;
  let rms = 0,
    weight = 0;
  for (const p of kept) {
    rms += p.w * (p.s - model(q, p.x, p.y)) ** 2;
    weight += p.w;
  }
  rms = Math.sqrt(rms / weight);
  if (rms > MISFIT * depth) return null;
  return (x, y) => model(q, x, y);
}

/** a · x = b for a small n × n system (Gaussian elimination); null when singular. */
function solve(a: Float64Array, b: Float64Array, n: number): Float64Array | null {
  const m = a.slice(),
    v = b.slice();
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r * n + c]!) > Math.abs(m[p * n + c]!)) p = r;
    if (Math.abs(m[p * n + c]!) < 1e-12) return null;
    for (let k = 0; k < n; k++) [m[c * n + k], m[p * n + k]] = [m[p * n + k]!, m[c * n + k]!];
    [v[c], v[p]] = [v[p]!, v[c]!];
    for (let r = c + 1; r < n; r++) {
      const f = m[r * n + c]! / m[c * n + c]!;
      for (let k = c; k < n; k++) m[r * n + k]! -= f * m[c * n + k]!;
      v[r]! -= f * v[c]!;
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let t = v[r]!;
    for (let k = r + 1; k < n; k++) t -= m[r * n + k]! * x[k]!;
    x[r] = t / m[r * n + r]!;
  }
  return x;
}

/** The mean over a (2r + 1) window along rows, then along columns, edges held. */
function boxBlur(v: Float32Array, w: number, h: number, r: number): Float32Array {
  const a = new Float32Array(v.length),
    b = new Float32Array(v.length);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += v[y * w + Math.min(w - 1, Math.max(0, x))]!;
    for (let x = 0; x < w; x++) {
      a[y * w + x] = s / (2 * r + 1);
      s += v[y * w + Math.min(w - 1, x + r + 1)]! - v[y * w + Math.max(0, x - r)]!;
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += a[Math.min(h - 1, Math.max(0, y)) * w + x]!;
    for (let y = 0; y < h; y++) {
      b[y * w + x] = s / (2 * r + 1);
      s += a[Math.min(h - 1, y + r + 1) * w + x]! - a[Math.max(0, y - r) * w + x]!;
    }
  }
  return b;
}

/** Laplace inside `free`, the rest fixed: coarse grids first, then over-relaxation at full size. */
function relax(m: Float32Array, free: Uint8Array, w: number, h: number): void {
  if (w > 12 && h > 12) {
    // Half size: average what is fixed, solve there, and start from it.
    const hw = Math.ceil(w / 2),
      hh = Math.ceil(h / 2);
    const cm = new Float32Array(hw * hh);
    const cf = new Uint8Array(hw * hh);
    for (let y = 0; y < hh; y++)
      for (let x = 0; x < hw; x++) {
        let s = 0,
          k = 0,
          anyFree = false;
        for (let yy = 2 * y; yy < Math.min(h, 2 * y + 2); yy++)
          for (let xx = 2 * x; xx < Math.min(w, 2 * x + 2); xx++) {
            if (free[yy * w + xx]) anyFree = true;
            else {
              s += m[yy * w + xx]!;
              k++;
            }
          }
        // A coarse cell is fixed only when all of it is.
        cf[y * hw + x] = anyFree ? 1 : 0;
        cm[y * hw + x] = k ? s / k : 0;
      }
    let any = 0;
    for (let i = 0; i < cf.length; i++) any += cf[i]!;
    if (any > 0 && any < cf.length) {
      relax(cm, cf, hw, hh);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          if (free[y * w + x]) m[y * w + x] = cm[(y >> 1) * hw + (x >> 1)]!;
    }
  }
  const omega = 1.8;
  for (let it = 0; it < 60; it++)
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!free[i]) continue;
        const avg = (m[i - 1]! + m[i + 1]! + m[i - w]! + m[i + w]!) / 4;
        m[i] = m[i]! + omega * (avg - m[i]!);
      }
}
