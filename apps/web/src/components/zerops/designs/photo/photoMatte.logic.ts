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
  /** The whole layer's longer side, when these pixels are a part of it: the border's width. */
  readonly side?: number;
  /** Where the person pressed (pixels): only pieces of the subject that hold a press stay. */
  readonly pressed?: ReadonlyArray<{ readonly x: number; readonly y: number }>;
  /** Every piece stays, however small (a sky seen through needles is many). */
  readonly allPieces?: boolean;
  /** Pixels surely in (a byte a pixel, non-zero: in), beside the model's own sure part. */
  readonly seeds?: Uint8Array;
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

/**
 * What the presses reached in the model's own answer: the cells of at least one half joined to a
 * press (eight ways), as a byte a pixel.
 */
function pressedPart(input: MatteInput, model: Uint8Array): Uint8Array {
  const { w, h, mw, mh, matte } = input;
  const cells = new Uint8Array(mw * mh);
  const stack: Array<number> = [];
  for (const at of input.pressed ?? []) {
    const c =
      Math.min(mh - 1, Math.max(0, Math.floor((at.y / h) * mh))) * mw +
      Math.min(mw - 1, Math.max(0, Math.floor((at.x / w) * mw)));
    if (matte[c]! >= 0.5 && !cells[c]) {
      cells[c] = 1;
      stack.push(c);
    }
  }
  while (stack.length > 0) {
    const c = stack.pop()!;
    const cx = c % mw,
      cy = (c / mw) | 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx,
          y = cy + dy;
        if (x < 0 || y < 0 || x >= mw || y >= mh) continue;
        const k = y * mw + x;
        if (cells[k] || matte[k]! < 0.5) continue;
        cells[k] = 1;
        stack.push(k);
      }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = Math.min(mh - 1, Math.floor(((y + 0.5) * mh) / h)) * mw;
    for (let x = 0; x < w; x++)
      out[y * w + x] =
        cells[row + Math.min(mw - 1, Math.floor(((x + 0.5) * mw) / w))]! && model[y * w + x]! >= 128
          ? 1
          : 0;
  }
  return out;
}

/** For each of `n` pixels, the two cells of `m` it lies between and how far along (edges held). */
function taps(n: number, m: number): { a: Int32Array; b: Int32Array; t: Float32Array } {
  const a = new Int32Array(n),
    b = new Int32Array(n),
    t = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const g = Math.min(m - 1, Math.max(0, ((i + 0.5) * m) / n - 0.5));
    a[i] = Math.floor(g);
    b[i] = Math.min(m - 1, a[i]! + 1);
    t[i] = g - a[i]!;
  }
  return { a, b, t };
}

/** Colour bins a channel (32 of 256), and what share of the subject a colour must be to belong. */
const BIN_SHIFT = 3;
const BINS = 32;
const LIKELY = 0.6;
/** How far the model is believed where the colour decides: its odds are held within 49 to 1. */
const TRUST = 0.98;
/** How far (RGB distance) a colour may lie off the line between subject and ground to be a mix. */
const OFF_LINE = 30;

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
  const IN = 2,
    ENV = 1;
  const state = new Uint8Array(n);
  // The model's answer at each pixel, looked up once (a byte: 0…255).
  const model = new Uint8Array(n);
  let ex0 = w,
    ey0 = h,
    ex1 = 0,
    ey1 = 0;
  // Bilinear from the model's grid, with each column's and row's cells and weights found once.
  const xs = taps(w, mw),
    ys = taps(h, mh);
  for (let y = 0; y < h; y++) {
    const r0 = ys.a[y]! * mw,
      r1 = ys.b[y]! * mw,
      ty = ys.t[y]!;
    for (let x = 0; x < w; x++) {
      const c0 = xs.a[x]!,
        c1 = xs.b[x]!,
        tx = xs.t[x]!;
      const at = (g: Float32Array) =>
        (g[r0 + c0]! * (1 - tx) + g[r0 + c1]! * tx) * (1 - ty) +
        (g[r1 + c0]! * (1 - tx) + g[r1 + c1]! * tx) * ty;
      const i = y * w + x;
      model[i] = Math.round(at(answer) * 255);
      if (at(sure) >= 0.5 || (input.seeds !== undefined && input.seeds[i]! > 0)) state[i] = IN;
      else if (at(env) > 0) state[i] = ENV;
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
  for (let y = Math.max(0, ey0 - padY); y <= Math.min(h - 1, ey1 + padY); y += step) {
    const row = Math.min(mh - 1, Math.floor(((y + 0.5) * mh) / h)) * mw;
    for (let x = Math.max(0, ex0 - padX); x <= Math.min(w - 1, ex1 + padX); x += step) {
      const i = y * w + x;
      if (state[i] === IN) fg[binOf(i * 4)]! += 1;
      else if (ground[row + Math.min(mw - 1, Math.floor(((x + 0.5) * mw) / w))]! >= 1)
        bg[binOf(i * 4)]! += 1;
    }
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
    for (let k = 0; k < 4; k++) {
      const j =
        k === 0
          ? x > 0
            ? i - 1
            : -1
          : k === 1
            ? x < w - 1
              ? i + 1
              : -1
            : k === 2
              ? i - w
              : i + w;
      if (j < 0 || j >= n || mask[j] || state[j] !== ENV) continue;
      const m = Math.min(TRUST, Math.max(1 - TRUST, model[j]! / 255));
      if ((m / (1 - m)) * share[binOf(j * 4)]! < LIKELY / (1 - LIKELY)) continue;
      mask[j] = 1;
      queue[tail++] = j;
    }
  }
  const modelAt = (i: number) => model[i]! / 255;
  closeUp(
    mask,
    w,
    h,
    modelAt,
    queue,
    input.pressed ? pressedPart(input, model) : null,
    input.allPieces ?? false,
  );
  const groundLike = (i: number) => share[binOf(i * 4)]! < 1;
  const changed = edge(
    pixels,
    w,
    h,
    mask,
    colours,
    model,
    groundLike,
    queue,
    input.side ?? Math.max(w, h),
  );
  const bx0 = changed.x0,
    by0 = changed.y0,
    bx1 = changed.x1,
    by1 = changed.y1;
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
 * shadow inside a wing), and stays ground where it does not (sky between crossed legs). Then the
 * pieces no press touched go (a scrap beside a knee); with no presses, pieces under a hundredth of
 * the largest (a twig end the model took in).
 */
function closeUp(
  mask: Uint8Array,
  w: number,
  h: number,
  modelAt: (i: number) => number,
  queue: Int32Array,
  reached: Uint8Array | null,
  allPieces: boolean,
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
      for (let q = 0; q < 4; q++) {
        const k =
          q === 0
            ? x > 0
              ? j - 1
              : -1
            : q === 1
              ? x < w - 1
                ? j + 1
                : -1
              : q === 2
                ? j - w
                : j + w;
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
  // The pieces of the cut that lie on what the presses reached in the model's own answer (a frame
  // the step between its tubes broke stays whole); no other piece stays.
  const held = new Set<number>();
  if (reached) for (let i = 0; i < mask.length; i++) if (mask[i] && reached[i]) held.add(label[i]!);
  for (const p of sizes) {
    const n = p.end - p.start;
    if (p.kind) {
      const id = label[queue[p.start]!]!;
      const loose = allPieces ? false : held.size > 0 ? !held.has(id) : n < largest / 100;
      if (loose) for (let q = p.start; q < p.end; q++) mask[queue[q]!] = 0;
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
  model: Uint8Array,
  groundLike: (i: number) => boolean,
  queue: Int32Array,
  side: number,
): { x0: number; y0: number; x1: number; y1: number } {
  const box = { x0: w, y0: h, x1: -1, y1: -1 };
  const ring = Math.max(2, Math.round(side / 700));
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
    for (let k = 0; k < 4; k++) {
      const j =
        k === 0
          ? x > 0
            ? i - 1
            : -1
          : k === 1
            ? x < w - 1
              ? i + 1
              : -1
            : k === 2
              ? i - w
              : i + w;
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
    const m = model[i]!;
    // Outside the grown cut only the thin ring; inside it, where the model wavers or the colour
    // is the ground's (hairs over water).
    const inside = mask[i] === 255;
    if (d <= ring || (inside && ((m > 5 && m < 250) || groundLike(i)))) {
      inBand[i] = 1;
      band.push(i);
    }
  }
  if (band.length === 0) return box;
  // Clean subject and clean ground (the model sure, not in the band) summed per cell of `step`
  // pixels, then over the window of cells round each cell: a border pixel reads its cell's means.
  const step = Math.max(1, Math.round(reach / 4));
  const cw = Math.ceil(w / step),
    ch = Math.ceil(h / step),
    cells = cw * ch;
  const sums = new Float64Array(cells * 8);
  for (let y = 0; y < h; y++) {
    const cy = ((y / step) | 0) * cw;
    for (let x = 0; x < w; x++) {
      const j = y * w + x;
      if (inBand[j]) continue;
      const m = model[j]!;
      const fore = mask[j] === 255 && m >= 128;
      if (!fore && !(mask[j] === 0 && m <= 128)) continue;
      const c = (cy + ((x / step) | 0)) * 8 + (fore ? 0 : 4);
      const o = j * 4;
      sums[c]! += pixels[o]!;
      sums[c + 1]! += pixels[o + 1]!;
      sums[c + 2]! += pixels[o + 2]!;
      sums[c + 3]! += 1;
    }
  }
  const r = Math.round(reach / step);
  const win = new Float64Array(cells * 8);
  // Rows then columns: a box of (2r + 1)² cells.
  const rows = new Float64Array(cells * 8);
  for (let cy = 0; cy < ch; cy++)
    for (let cx = 0; cx < cw; cx++)
      for (let dx = -r; dx <= r; dx++) {
        const xx = cx + dx;
        if (xx < 0 || xx >= cw) continue;
        const from = (cy * cw + xx) * 8,
          to = (cy * cw + cx) * 8;
        for (let k = 0; k < 8; k++) rows[to + k]! += sums[from + k]!;
      }
  for (let cy = 0; cy < ch; cy++)
    for (let cx = 0; cx < cw; cx++)
      for (let dy = -r; dy <= r; dy++) {
        const yy = cy + dy;
        if (yy < 0 || yy >= ch) continue;
        const from = (yy * cw + cx) * 8,
          to = (cy * cw + cx) * 8;
        for (let k = 0; k < 8; k++) win[to + k]! += rows[from + k]!;
      }
  // A border pixel's means: the four nearest cells, blended by distance (no steps between cells).
  const at = new Float64Array(8);
  for (const i of band) {
    const x = i % w,
      y = (i / w) | 0;
    const gx = Math.min(cw - 1, Math.max(0, (x + 0.5) / step - 0.5)),
      gy = Math.min(ch - 1, Math.max(0, (y + 0.5) / step - 0.5));
    const x0 = Math.floor(gx),
      y0 = Math.floor(gy),
      x1 = Math.min(cw - 1, x0 + 1),
      y1 = Math.min(ch - 1, y0 + 1),
      tx = gx - x0,
      ty = gy - y0;
    const q00 = (y0 * cw + x0) * 8,
      q10 = (y0 * cw + x1) * 8,
      q01 = (y1 * cw + x0) * 8,
      q11 = (y1 * cw + x1) * 8;
    for (let k = 0; k < 8; k++)
      at[k] =
        (win[q00 + k]! * (1 - tx) + win[q10 + k]! * tx) * (1 - ty) +
        (win[q01 + k]! * (1 - tx) + win[q11 + k]! * tx) * ty;
    const fc = at[3]!,
      bc = at[7]!;
    const fr = at[0]!,
      fg = at[1]!,
      fb = at[2]!,
      br = at[4]!,
      bgc = at[5]!,
      bb = at[6]!;
    if (fc < 0.5 || bc < 0.5) continue;
    const F = [fr / fc, fg / fc, fb / fc],
      B = [br / bc, bgc / bc, bb / bc];
    const o = i * 4;
    const d0 = F[0]! - B[0]!,
      d1 = F[1]! - B[1]!,
      d2 = F[2]! - B[2]!;
    const span = d0 * d0 + d1 * d1 + d2 * d2;
    if (span < 30 * 30) continue;
    const along =
      ((pixels[o]! - B[0]!) * d0 + (pixels[o + 1]! - B[1]!) * d1 + (pixels[o + 2]! - B[2]!) * d2) /
      span;
    // A colour that is no mix of the two (a pale thing behind, brighter than both) is not unmixed:
    // the growth's answer stands.
    const off = Math.hypot(
      pixels[o]! - B[0]! - along * d0,
      pixels[o + 1]! - B[1]! - along * d1,
      pixels[o + 2]! - B[2]! - along * d2,
    );
    if (off > Math.max(OFF_LINE, 0.5 * Math.sqrt(span))) continue;
    const a = Math.min(1, Math.max(0, along));
    mask[i] = Math.round(a * 255);
    if (a <= 0) continue;
    box.x0 = Math.min(box.x0, x);
    box.x1 = Math.max(box.x1, x);
    box.y0 = Math.min(box.y0, y);
    box.y1 = Math.max(box.y1, y);
    // The subject's own colour: the pixel with the ground taken out, the local subject's if faint.
    for (let k = 0; k < 3; k++) {
      const un = (pixels[o + k]! - (1 - a) * B[k]!) / a;
      const t = Math.min(1, a / 0.5);
      colours[o + k] = Math.round(Math.min(255, Math.max(0, un * t + F[k]! * (1 - t))));
    }
  }
  return box;
}
