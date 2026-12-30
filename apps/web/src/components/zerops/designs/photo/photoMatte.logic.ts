/**
 * The matte step: a cut-out model's soft answer (which pixels are the subject) made into a cut a
 * person can put on another ground, along the picture's own edges. Pure; it runs in the cut-out
 * worker.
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

/**
 * What the model is sure of, and what it is not sure of but touches it: a thin leg or a beak's tip
 * comes back at a third or a half, and would fall off a cut at one half. Grown from the sure part
 * over everything above `FAINT` that touches it, and lifted to sure by `FULL`; faint patches that
 * touch nothing sure go.
 */
const SURE = 0.6;
const FAINT = 0.1;
const FULL = 0.45;

export function growMatte(matte: Float32Array, mw: number, mh: number): Float32Array {
  const reached = new Uint8Array(mw * mh);
  const stack: Array<number> = [];
  for (let i = 0; i < matte.length; i++)
    if (matte[i]! >= SURE) {
      reached[i] = 1;
      stack.push(i);
    }
  while (stack.length > 0) {
    const i = stack.pop()!;
    const x = i % mw,
      y = (i / mw) | 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx,
          ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= mw || ny >= mh) continue;
        const j = ny * mw + nx;
        if (reached[j] || matte[j]! < FAINT) continue;
        reached[j] = 1;
        stack.push(j);
      }
  }
  const out = new Float32Array(matte.length);
  for (let i = 0; i < out.length; i++) {
    if (!reached[i]) continue;
    const t = Math.min(1, Math.max(0, (matte[i]! - FAINT) / (FULL - FAINT)));
    out[i] = t * t * (3 - 2 * t);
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

/** Colour bins a channel (32 of 256), and what share of the subject a colour must be to belong. */
const BIN_SHIFT = 3;
const BINS = 32;
const LIKELY = 0.6;

/**
 * The cut-out as a person uses it: inside the subject fully opaque, only the true border soft, and
 * the border's colour the subject's own. The model says roughly where the subject is; the picture
 * says where it ends. Seeds are where the model is sure; the subject grows from them, inside the
 * model's envelope, over pixels whose colour belongs to the subject more than to the ground around
 * it (a 32³ colour count of each); what is doubtful stays out. Holes are filled. On a thin ring
 * along the border each pixel is unmixed between the local subject and ground colours: its share
 * is the cover, and the subject's colour replaces the ground's in it.
 */
export interface Cut {
  /** The subject's cover, a byte a layer pixel. */
  readonly mask: Uint8Array;
  /** Its own colours along the border, where they differ from the layer's: a box, straight RGBA. */
  readonly colours: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly pixels: Uint8Array;
  } | null;
}

export function cutMatte(input: MatteInput): Cut {
  const { pixels, w, h, matte: answer, mw, mh } = input;
  const n = w * h;
  const grown = growMatte(answer, mw, mh);
  // On the model's grid: seeds (sure, one cell in from their edge), the envelope (reached, two
  // cells out) and the ground counted for colour (five cells out, clear of thin parts the model missed).
  const sure = new Float32Array(mw * mh),
    env = new Float32Array(mw * mh),
    ground = new Float32Array(mw * mh);
  const near = cellsFrom(grown, mw, mh);
  for (let y = 0; y < mh; y++)
    for (let x = 0; x < mw; x++) {
      let allSure = true;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = Math.min(mw - 1, Math.max(0, x + dx)),
            ny = Math.min(mh - 1, Math.max(0, y + dy));
          if (answer[ny * mw + nx]! < SURE) allSure = false;
        }
      const i = y * mw + x;
      sure[i] = allSure ? 1 : 0;
      env[i] = near[i]! <= 2 ? 1 : 0;
      ground[i] = near[i]! >= 5 ? 1 : 0;
    }
  const sx = mw / w,
    sy = mh / h;
  const IN = 2,
    ENV = 1;
  const state = new Uint8Array(n);
  let ex0 = w,
    ey0 = h,
    ex1 = 0,
    ey1 = 0;
  for (let y = 0; y < h; y++) {
    const gy = (y + 0.5) * sy - 0.5;
    for (let x = 0; x < w; x++) {
      const gx = (x + 0.5) * sx - 0.5;
      const i = y * w + x;
      if (sample(sure, mw, mh, gx, gy) >= 0.5) state[i] = IN;
      else if (sample(env, mw, mh, gx, gy) > 0) state[i] = ENV;
      if (state[i]) {
        ex0 = Math.min(ex0, x);
        ex1 = Math.max(ex1, x);
        ey0 = Math.min(ey0, y);
        ey1 = Math.max(ey1, y);
      }
    }
  }
  const mask = new Uint8Array(n);
  const colours = new Uint8Array(pixels);
  if (ex1 < ex0) return { mask, colours: null };
  // The colour counts: the subject from its seeds, the ground from around the envelope.
  const binOf = (o: number) =>
    ((pixels[o]! >> BIN_SHIFT) * BINS + (pixels[o + 1]! >> BIN_SHIFT)) * BINS +
    (pixels[o + 2]! >> BIN_SHIFT);
  const fg = new Float32Array(BINS ** 3),
    bg = new Float32Array(BINS ** 3);
  const padX = Math.round((ex1 - ex0) * 0.15),
    padY = Math.round((ey1 - ey0) * 0.15);
  const step = Math.max(1, Math.round(Math.sqrt(n / 2_000_000)));
  for (let y = Math.max(0, ey0 - padY); y <= Math.min(h - 1, ey1 + padY); y += step)
    for (let x = Math.max(0, ex0 - padX); x <= Math.min(w - 1, ex1 + padX); x += step) {
      const i = y * w + x;
      if (state[i] === IN) fg[binOf(i * 4)]! += 1;
      else if (sample(ground, mw, mh, (x + 0.5) * sx - 0.5, (y + 0.5) * sy - 0.5) >= 1)
        bg[binOf(i * 4)]! += 1;
    }
  const share = likeness(spread(fg), spread(bg));
  // The subject grows from its seeds over what is its colour, inside the envelope.
  const queue = new Int32Array(n);
  let head = 0,
    tail = 0;
  for (let i = 0; i < n; i++)
    if (state[i] === IN) {
      mask[i] = 1;
      queue[tail++] = i;
    }
  while (head < tail) {
    const i = queue[head++]!;
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (j < 0 || j >= n || mask[j] || state[j] !== ENV) continue;
      const m = Math.min(
        0.98,
        Math.max(
          0.02,
          sample(answer, mw, mh, ((j % w) + 0.5) * sx - 0.5, (((j / w) | 0) + 0.5) * sy - 0.5),
        ),
      );
      if ((m / (1 - m)) * share[binOf(j * 4)]! < LIKELY / (1 - LIKELY)) continue;
      mask[j] = 1;
      queue[tail++] = j;
    }
  }
  const modelAt = (i: number) =>
    sample(answer, mw, mh, ((i % w) + 0.5) * sx - 0.5, (((i / w) | 0) + 0.5) * sy - 0.5);
  closeUp(mask, w, h, modelAt, queue);
  const groundLike = (i: number) => share[binOf(i * 4)]! < 1;
  edge(pixels, w, h, mask, colours, modelAt, groundLike, queue);
  let bx0 = w,
    by0 = h,
    bx1 = -1,
    by1 = -1;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (
      colours[o] === pixels[o] &&
      colours[o + 1] === pixels[o + 1] &&
      colours[o + 2] === pixels[o + 2]
    )
      continue;
    const x = i % w,
      y = (i / w) | 0;
    bx0 = Math.min(bx0, x);
    bx1 = Math.max(bx1, x);
    by0 = Math.min(by0, y);
    by1 = Math.max(by1, y);
  }
  if (bx1 < 0) return { mask, colours: null };
  const bw = bx1 - bx0 + 1,
    bh = by1 - by0 + 1;
  const box = new Uint8Array(bw * bh * 4);
  for (let y = 0; y < bh; y++)
    box.set(colours.subarray(((by0 + y) * w + bx0) * 4, ((by0 + y) * w + bx1 + 1) * 4), y * bw * 4);
  return { mask, colours: { x: bx0, y: by0, w: bw, h: bh, pixels: box } };
}

/** Cells (chessboard steps) from the nearest reached cell of the grown answer, up to 8. */
function cellsFrom(grown: Float32Array, mw: number, mh: number): Uint8Array {
  const d = new Uint8Array(mw * mh).fill(8);
  for (let i = 0; i < d.length; i++) if (grown[i]! > 0) d[i] = 0;
  for (let k = 0; k < 8; k++)
    for (let y = 0; y < mh; y++)
      for (let x = 0; x < mw; x++) {
        const i = y * mw + x;
        let m = d[i]!;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx,
              ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < mw && ny < mh) m = Math.min(m, d[ny * mw + nx]! + 1);
          }
        d[i] = m;
      }
  return d;
}

/** Each count spread over its neighbouring bins (3³), so a colour seen once nearby still counts. */
function spread(count: Float32Array): Float32Array {
  let a = count;
  for (const stride of [1, BINS, BINS * BINS]) {
    const b = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) {
      const c = ((i / stride) | 0) % BINS;
      b[i] = a[i]! + (c > 0 ? a[i - stride]! : 0) + (c < BINS - 1 ? a[i + stride]! : 0);
    }
    a = b;
  }
  return a;
}

/** How much likelier a colour is on the subject than on the ground; a colour seen on neither is even. */
function likeness(fg: Float32Array, bg: Float32Array): Float32Array {
  let nf = 0,
    nb = 0;
  for (let i = 0; i < fg.length; i++) {
    nf += fg[i]!;
    nb += bg[i]!;
  }
  const out = new Float32Array(fg.length);
  for (let i = 0; i < fg.length; i++) {
    out[i] = (fg[i]! + 1) / (nf + fg.length) / ((bg[i]! + 1) / (nb + bg.length));
  }
  return out;
}

/**
 * Ground the subject closes in on all sides becomes the subject where the model calls it so (a
 * shadow inside a wing), and stays ground where it does not (sky between crossed legs). Then pieces
 * of the subject under a hundredth of the largest go (a twig end the model took in).
 */
function closeUp(
  mask: Uint8Array,
  w: number,
  h: number,
  modelAt: (i: number) => number,
  queue: Int32Array,
): void {
  const label = new Int32Array(mask.length);
  // Pieces of one kind (subject or ground), four-connected: their pixels in `queue`, from `start`.
  const piece = (i: number, id: number, start: number) => {
    const kind = mask[i];
    let tail = start;
    label[i] = id;
    queue[tail++] = i;
    for (let head = start; head < tail; head++) {
      const j = queue[head]!;
      const x = j % w;
      for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) {
        if (k < 0 || k >= mask.length || label[k] || mask[k] !== kind) continue;
        label[k] = id;
        queue[tail++] = k;
      }
    }
    return tail;
  };
  let id = 0;
  const sizes: Array<{ start: number; end: number; kind: number }> = [];
  let at = 0;
  for (let i = 0; i < mask.length; i++) {
    if (label[i]) continue;
    const end = piece(i, ++id, at);
    sizes.push({ start: at, end, kind: mask[i]! });
    at = end;
  }
  let largest = 0;
  for (const p of sizes) if (p.kind) largest = Math.max(largest, p.end - p.start);
  for (const p of sizes) {
    const n = p.end - p.start;
    if (p.kind) {
      if (n < largest / 100) for (let q = p.start; q < p.end; q++) mask[queue[q]!] = 0;
      continue;
    }
    let border = false,
      model = 0;
    for (let q = p.start; q < p.end; q++) {
      const j = queue[q]!;
      const x = j % w;
      if (x === 0 || x === w - 1 || j < w || j >= mask.length - w) border = true;
      model += modelAt(j);
    }
    if (!border && model / n >= 0.5) for (let q = p.start; q < p.end; q++) mask[queue[q]!] = 1;
  }
  for (let i = 0; i < mask.length; i++) mask[i] = mask[i] ? 255 : 0;
}

/**
 * The border: pixels within `ring` of it, and those near it the model is unsure of (a plume's
 * hairs over water) or whose colour is the ground's, are unmixed between the subject's and the ground's colours nearby (means
 * over a window, from pixels the model is sure of on each side). Their share of the subject is
 * the cover; their colour becomes the subject's. Where the two colours are too alike to tell, the
 * border stays where the growth put it.
 */
function edge(
  pixels: Uint8Array,
  w: number,
  h: number,
  mask: Uint8Array,
  colours: Uint8Array,
  modelAt: (i: number) => number,
  groundLike: (i: number) => boolean,
  queue: Int32Array,
): void {
  const ring = Math.max(2, Math.round(Math.max(w, h) / 700));
  const soft = ring * 6;
  const reach = soft + ring * 2;
  // Distance from the border, in steps, up to `soft` on each side.
  const far = 255;
  const dist = new Uint8Array(mask.length).fill(far);
  let head = 0,
    tail = 0;
  for (let i = 0; i < mask.length; i++) {
    const x = i % w;
    const m = mask[i];
    if (
      (x > 0 && mask[i - 1] !== m) ||
      (x < w - 1 && mask[i + 1] !== m) ||
      (i >= w && mask[i - w] !== m) ||
      (i + w < mask.length && mask[i + w] !== m)
    ) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++]!;
    const d = dist[i]! + 1;
    if (d > soft) continue;
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (j < 0 || j >= mask.length || dist[j]! <= d) continue;
      dist[j] = d;
      queue[tail++] = j;
    }
  }
  const inBand = new Uint8Array(mask.length);
  const band: Array<number> = [];
  for (let i = 0; i < mask.length; i++) {
    const d = dist[i]!;
    if (d === far) continue;
    const m = modelAt(i);
    if (d <= ring || (m > 0.02 && m < 0.98) || (mask[i] === 255 && groundLike(i))) {
      inBand[i] = 1;
      band.push(i);
    }
  }
  if (band.length === 0) return;
  const before = mask.slice();
  const clean = (j: number, inside: boolean) => {
    if (inBand[j]) return false;
    const m = modelAt(j);
    return inside ? before[j] === 255 && m >= 0.5 : before[j] === 0 && m <= 0.5;
  };
  const s = Math.max(1, Math.round(reach / 4));
  for (const i of band) {
    const x = i % w,
      y = (i / w) | 0;
    let fr = 0,
      fg = 0,
      fb = 0,
      fc = 0,
      br = 0,
      bgc = 0,
      bb = 0,
      bc = 0;
    for (let dy = -reach; dy <= reach; dy += s) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -reach; dx <= reach; dx += s) {
        const xx = x + dx;
        if (xx < 0 || xx >= w) continue;
        const j = yy * w + xx,
          o = j * 4;
        if (clean(j, true)) {
          fr += pixels[o]!;
          fg += pixels[o + 1]!;
          fb += pixels[o + 2]!;
          fc++;
        } else if (clean(j, false)) {
          br += pixels[o]!;
          bgc += pixels[o + 1]!;
          bb += pixels[o + 2]!;
          bc++;
        }
      }
    }
    if (fc === 0 || bc === 0) continue;
    const F = [fr / fc, fg / fc, fb / fc],
      B = [br / bc, bgc / bc, bb / bc];
    const o = i * 4;
    const d0 = F[0]! - B[0]!,
      d1 = F[1]! - B[1]!,
      d2 = F[2]! - B[2]!;
    const span = d0 * d0 + d1 * d1 + d2 * d2;
    if (span < 30 * 30) continue;
    const a = Math.min(
      1,
      Math.max(
        0,
        ((pixels[o]! - B[0]!) * d0 +
          (pixels[o + 1]! - B[1]!) * d1 +
          (pixels[o + 2]! - B[2]!) * d2) /
          span,
      ),
    );
    mask[i] = Math.round(a * 255);
    if (a <= 0) continue;
    // The subject's own colour: the pixel with the ground taken out, the local subject's if faint.
    for (let k = 0; k < 3; k++) {
      const un = (pixels[o + k]! - (1 - a) * B[k]!) / a;
      const t = Math.min(1, a / 0.5);
      colours[o + k] = Math.round(Math.min(255, Math.max(0, un * t + F[k]! * (1 - t))));
    }
  }
}
