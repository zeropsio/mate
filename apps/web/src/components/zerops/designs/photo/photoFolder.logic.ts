/**
 * A photo as a design keeps it: a folder beside the page's pictures, `assets/<name>.photo/`, holding
 * one flat picture per state Done wrote (`egret-<n>.webp`, what the page shows, named as the photo
 * is, as a person sees a picture's name) and the tiles of
 * its layers (`t-<digest>.png`, named by what they hold, so states share them; PNG keeps a
 * layer's pixels as they are, their alpha straight). A state's
 * layers ride inside its own flat picture, in a chunk of the WebP file browsers pass over: the
 * folder holds no text, so nothing of it travels with the design's pages. A layer that starts
 * from the page's own picture keeps that picture as it was and has tiles only where it changed.
 * Pure: the editor and Done ask these.
 */
import type { Adjustment, CurvePoint, LevelsValues } from "./photoAdjust.logic.ts";

/** A layer's pixels, and its mask, are kept in squares this many pixels a side. */
export const TILE = 1024;

/** One kept square of a layer: its place in the layer's grid of `TILE` squares, and its file. */
export interface SavedTile {
  readonly col: number;
  readonly row: number;
  readonly file: string;
}

export interface SavedLayer {
  readonly name: string;
  readonly visible: boolean;
  readonly opacity: number;
  readonly blend: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly sx: number;
  readonly sy: number;
  readonly turn: number;
  /** A layer of light that works only on the layer below. */
  readonly clip: boolean;
  /** Its mask is kept, not used. */
  readonly maskOff: boolean;
  /** A layer of light's settings; none for a layer of pixels. */
  readonly adjust?: Adjustment;
  /** A picture of the design (`assets/…`) its pixels start from, under its own tiles. */
  readonly source?: string;
  /** Its own pixels, a tile a square; a square with none is the source's, or empty. */
  readonly tiles: ReadonlyArray<SavedTile>;
  /** Its mask, a tile a square, the layer's own size; none: no mask. */
  readonly mask?: ReadonlyArray<SavedTile>;
}

/** A photo as one Done left it. */
export interface PhotoState {
  readonly w: number;
  readonly h: number;
  /** Bottom to top. */
  readonly layers: ReadonlyArray<SavedLayer>;
}

/** Where a photo stands for a page's picture, and the state it shows (none: a plain picture). */
export interface PhotoPlace {
  readonly folder: string;
  readonly state: number | null;
}

const FLAT = /^(assets\/(?:.+\/)?([^/]+)\.photo)\/\2-(\d+)\.webp$/u;

/**
 * The photo a page's picture is: a plain picture of the design (`assets/egret.jpg`) opens as a new
 * photo in a folder of its own name (`assets/egret.photo`); a photo's flat picture opens the
 * state its number says. Null for what is no picture of the design.
 */
export function photoPlaceOf(src: string): PhotoPlace | null {
  const flat = FLAT.exec(src);
  if (flat) return { folder: flat[1]!, state: Number(flat[3]) };
  if (!src.startsWith("assets/") || src.includes(".photo/")) return null;
  const dot = src.lastIndexOf(".");
  const stem = dot > src.lastIndexOf("/") ? src.slice(0, dot) : src;
  return { folder: `${stem}.photo`, state: null };
}

export const flatFile = (folder: string, state: number) =>
  `${folder}/${folder.slice(folder.lastIndexOf("/") + 1, -".photo".length)}-${state}.webp`;

/** A tile's file: named by a digest of what it holds (hex), so the same pixels are one file. */
export const tileFile = (folder: string, digest: string) => `${folder}/t-${digest}.png`;

/** A photo's tile: no picture a person picks, only its editor reads it. */
export const isPhotoTile = (file: string) => /\.photo\/t-[0-9a-f]+\.png$/u.test(file);

/**
 * The number a new Done writes: one past the highest state the folder holds. Never one a state
 * has: an undo, History or a colleague's page may point at any of them.
 */
export function nextState(folder: string, files: Iterable<string>): number {
  let top = 0;
  for (const file of files) {
    const flat = FLAT.exec(file);
    if (flat && flat[1] === folder) top = Math.max(top, Number(flat[3]));
  }
  return top + 1;
}

/** The squares of a layer `w` × `h` in its `TILE` grid, each with the box of its pixels. */
export function cellsOf(w: number, h: number) {
  const out: Array<{ col: number; row: number; x: number; y: number; w: number; h: number }> = [];
  for (let row = 0; row * TILE < h; row++)
    for (let col = 0; col * TILE < w; col++)
      out.push({
        col,
        row,
        x: col * TILE,
        y: row * TILE,
        w: Math.min(TILE, w - col * TILE),
        h: Math.min(TILE, h - row * TILE),
      });
  return out;
}

const filesOf = (state: PhotoState | null) =>
  new Set(state?.layers.flatMap((l) => [...l.tiles, ...(l.mask ?? [])].map((t) => t.file)) ?? []);

/**
 * What Done sends, in its order: the tiles `now` holds that the photo did not hold when it was
 * opened and the folder does not hold either, one after another, and then the flat picture. A
 * page is pointed at the flat picture only once it has arrived, so it never points at a picture
 * whose tiles are not there.
 */
export function doneSends(
  opened: PhotoState | null,
  now: PhotoState,
  flat: string,
  folderHas: (file: string) => boolean,
): ReadonlyArray<string> {
  const had = filesOf(opened);
  const tiles = [...filesOf(now)].filter((file) => !had.has(file) && !folderHas(file));
  return [...tiles, flat];
}

// ── The state in its flat picture ─────────────────────────────────────────────────────────────
// A WebP file is a RIFF list of chunks (Google's WebP container). Its extended form (`VP8X`) may
// hold chunks of any other name after the picture, which decoders skip; a photo's state is one,
// `MPHO`, its UTF-8 JSON.

const STATE_CHUNK = "MPHO";
const ascii = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!);
const u32 = (bytes: Uint8Array, at: number) =>
  (bytes[at]! | (bytes[at + 1]! << 8) | (bytes[at + 2]! << 16) | (bytes[at + 3]! << 24)) >>> 0;
const putU32 = (bytes: Uint8Array, at: number, v: number) => {
  bytes[at] = v & 255;
  bytes[at + 1] = (v >>> 8) & 255;
  bytes[at + 2] = (v >>> 16) & 255;
  bytes[at + 3] = (v >>> 24) & 255;
};

function chunksOf(webp: Uint8Array): Array<{ name: string; at: number; size: number }> | null {
  if (webp.length < 12 || ascii(webp, 0) !== "RIFF" || ascii(webp, 8) !== "WEBP") return null;
  const out: Array<{ name: string; at: number; size: number }> = [];
  for (let at = 12; at + 8 <= webp.length;) {
    const size = u32(webp, at + 4);
    if (at + 8 + size > webp.length) return null;
    out.push({ name: ascii(webp, at), at, size });
    at += 8 + size + (size & 1);
  }
  return out;
}

/** A picture's size from its first image chunk: lossy `VP8 `, lossless `VP8L`. */
function sizeOf(webp: Uint8Array, c: { name: string; at: number }) {
  const d = c.at + 8;
  if (c.name === "VP8 ")
    return {
      w: (webp[d + 6]! | (webp[d + 7]! << 8)) & 0x3fff,
      h: (webp[d + 8]! | (webp[d + 9]! << 8)) & 0x3fff,
    };
  const bits = u32(webp, d + 1);
  return { w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1 };
}

const chunk = (name: string, data: Uint8Array) => {
  const out = new Uint8Array(8 + data.length + (data.length & 1));
  for (let i = 0; i < 4; i++) out[i] = name.charCodeAt(i);
  putU32(out, 4, data.length);
  out.set(data, 8);
  return out;
};

/** The flat picture `webp` holding `state`; null when `webp` is no WebP file. */
export function withState(webp: Uint8Array, state: PhotoState): Uint8Array | null {
  const chunks = chunksOf(webp);
  if (!chunks || chunks.length === 0) return null;
  const kept = chunks.filter((c) => c.name !== STATE_CHUNK);
  const parts: Array<Uint8Array> = [];
  if (kept[0]!.name !== "VP8X") {
    const { w, h } = sizeOf(webp, kept[0]!);
    const head = new Uint8Array(10);
    // No flags: an extended file whose only extra is a chunk decoders skip.
    head[4] = (w - 1) & 255;
    head[5] = ((w - 1) >>> 8) & 255;
    head[6] = ((w - 1) >>> 16) & 255;
    head[7] = (h - 1) & 255;
    head[8] = ((h - 1) >>> 8) & 255;
    head[9] = ((h - 1) >>> 16) & 255;
    parts.push(chunk("VP8X", head));
  }
  for (const c of kept) parts.push(webp.subarray(c.at, c.at + 8 + c.size + (c.size & 1)));
  parts.push(chunk(STATE_CHUNK, new TextEncoder().encode(JSON.stringify(state))));
  const length = 12 + parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(length);
  out.set(webp.subarray(0, 12));
  putU32(out, 4, length - 8);
  let at = 12;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/**
 * A picture as it leaves the design (a link, a folder, an export): without a photo's state, whose
 * layer names are a person's words. The extended head the state needed goes with it, so a flat
 * picture leaves as the encoder wrote it. Any other file comes back as it is.
 */
export function withoutState(bytes: Uint8Array): Uint8Array {
  const chunks = chunksOf(bytes);
  if (!chunks?.some((c) => c.name === STATE_CHUNK)) return bytes;
  let kept = chunks.filter((c) => c.name !== STATE_CHUNK);
  // A head of no flags over one picture says nothing the picture does not.
  if (kept.length === 2 && kept[0]!.name === "VP8X" && bytes[kept[0]!.at + 8] === 0)
    kept = kept.slice(1);
  const parts = kept.map((c) => bytes.subarray(c.at, c.at + 8 + c.size + (c.size & 1)));
  const out = new Uint8Array(12 + parts.reduce((n, p) => n + p.length, 0));
  out.set(bytes.subarray(0, 12));
  putU32(out, 4, out.length - 8);
  let at = 12;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The state a flat picture holds; null for a picture without one, or one that is not whole. */
export function stateIn(webp: Uint8Array): PhotoState | null {
  const c = chunksOf(webp)?.find((one) => one.name === STATE_CHUNK);
  if (!c) return null;
  try {
    return readState(
      JSON.parse(new TextDecoder().decode(webp.subarray(c.at + 8, c.at + 8 + c.size))),
    );
  } catch {
    return null;
  }
}

// ── Reading a state: whole, or not at all ─────────────────────────────────────────────────────

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

const pointsOf = (v: unknown): ReadonlyArray<CurvePoint> | null =>
  Array.isArray(v) &&
  v.length >= 2 &&
  v.every((p) => Array.isArray(p) && p.length === 2 && isNum(p[0]) && isNum(p[1]))
    ? (v as ReadonlyArray<CurvePoint>)
    : null;

const levelsOf = (v: unknown): LevelsValues | null =>
  isObj(v) && ["inBlack", "inWhite", "gamma", "outBlack", "outWhite"].every((k) => isNum(v[k]))
    ? (v as unknown as LevelsValues)
    : null;

function adjustOf(v: unknown): Adjustment | null {
  if (!isObj(v)) return null;
  const channels = v["channels"];
  if (v["kind"] === "curves") {
    const points = pointsOf(v["points"]);
    const own =
      channels === undefined ? [] : Array.isArray(channels) ? channels.map(pointsOf) : [null];
    if (!points || own.some((c) => c === null)) return null;
    return {
      kind: "curves",
      points,
      ...(channels === undefined
        ? {}
        : { channels: own as ReadonlyArray<ReadonlyArray<CurvePoint>> }),
    };
  }
  if (v["kind"] === "levels") {
    const all = levelsOf(v);
    const own =
      channels === undefined ? [] : Array.isArray(channels) ? channels.map(levelsOf) : [null];
    if (!all || own.some((c) => c === null)) return null;
    return {
      kind: "levels",
      ...all,
      ...(channels === undefined ? {} : { channels: own as ReadonlyArray<LevelsValues> }),
    };
  }
  if (v["kind"] === "hue" && isNum(v["hue"]) && isNum(v["saturation"]) && isNum(v["lightness"]))
    return { kind: "hue", hue: v["hue"], saturation: v["saturation"], lightness: v["lightness"] };
  return null;
}

const tilesOf = (v: unknown, w: number, h: number): ReadonlyArray<SavedTile> | null => {
  if (!Array.isArray(v)) return null;
  const tiles = v.filter(
    (t): t is SavedTile =>
      isObj(t) &&
      Number.isInteger(t["col"]) &&
      Number.isInteger(t["row"]) &&
      (t["col"] as number) >= 0 &&
      (t["row"] as number) >= 0 &&
      (t["col"] as number) * TILE < w &&
      (t["row"] as number) * TILE < h &&
      typeof t["file"] === "string",
  );
  return tiles.length === v.length ? tiles : null;
};

function layerOf(v: unknown): SavedLayer | null {
  if (!isObj(v)) return null;
  const { name, visible, opacity, blend, x, y, w, h, sx, sy, turn, clip, maskOff } = v;
  if (
    typeof name !== "string" ||
    typeof visible !== "boolean" ||
    typeof blend !== "string" ||
    typeof clip !== "boolean" ||
    typeof maskOff !== "boolean" ||
    ![opacity, x, y, w, h, sx, sy, turn].every(isNum) ||
    (w as number) <= 0 ||
    (h as number) <= 0
  )
    return null;
  const adjust = v["adjust"] === undefined ? undefined : adjustOf(v["adjust"]);
  const tiles = tilesOf(v["tiles"], w as number, h as number);
  const mask = v["mask"] === undefined ? undefined : tilesOf(v["mask"], w as number, h as number);
  const source = v["source"];
  if (adjust === null || tiles === null || mask === null) return null;
  if (source !== undefined && typeof source !== "string") return null;
  return {
    name,
    visible,
    opacity: opacity as number,
    blend,
    x: x as number,
    y: y as number,
    w: w as number,
    h: h as number,
    sx: sx as number,
    sy: sy as number,
    turn: turn as number,
    clip,
    maskOff,
    ...(adjust ? { adjust } : {}),
    ...(source === undefined ? {} : { source }),
    tiles,
    ...(mask ? { mask } : {}),
  };
}

/** A state as JSON gave it, whole, or null: a damaged state never opens half. */
export function readState(v: unknown): PhotoState | null {
  if (!isObj(v) || !isNum(v["w"]) || !isNum(v["h"]) || !Array.isArray(v["layers"])) return null;
  const layers = v["layers"].map(layerOf);
  if (layers.length === 0 || layers.some((l) => l === null)) return null;
  return { w: v["w"], h: v["h"], layers: layers as ReadonlyArray<SavedLayer> };
}

// ── Tiles as PNG files: a layer's pixels kept exactly, alpha straight ───────────────────────────
// Written and read here with PNG's own row filter "sub" alone, so a tile reads back byte for
// byte; the deflate and the inflate are the browser's (`CompressionStream`), done around these.

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (bytes: Uint8Array) => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const putBe32 = (bytes: Uint8Array, at: number, v: number) => {
  bytes[at] = (v >>> 24) & 255;
  bytes[at + 1] = (v >>> 16) & 255;
  bytes[at + 2] = (v >>> 8) & 255;
  bytes[at + 3] = v & 255;
};
const be32At = (bytes: Uint8Array, at: number) =>
  ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0;

/** A tile's rows as PNG filters them before the deflate: each row "sub"; `channels` 4 (RGBA) or 1 (grey). */
export function pngRows(pixels: Uint8Array, w: number, h: number, channels: 1 | 4): Uint8Array {
  const line = w * channels;
  const out = new Uint8Array(h * (line + 1));
  for (let y = 0; y < h; y++) {
    const o = y * (line + 1);
    const i = y * line;
    out[o] = 1;
    for (let x = 0; x < channels; x++) out[o + 1 + x] = pixels[i + x]!;
    for (let x = channels; x < line; x++)
      out[o + 1 + x] = (pixels[i + x]! - pixels[i + x - channels]!) & 255;
  }
  return out;
}

/** A PNG file of rows filtered by `pngRows` and deflated (zlib): its header, its data, its end. */
export function pngFile(w: number, h: number, channels: 1 | 4, deflated: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + 25 + 12 + deflated.length + 12);
  out.set(PNG_SIGNATURE);
  let at = 8;
  const chunk = (name: string, data: Uint8Array) => {
    putBe32(out, at, data.length);
    for (let i = 0; i < 4; i++) out[at + 4 + i] = name.charCodeAt(i);
    out.set(data, at + 8);
    putBe32(out, at + 8 + data.length, crc32(out.subarray(at + 4, at + 8 + data.length)));
    at += 12 + data.length;
  };
  const head = new Uint8Array(13);
  putBe32(head, 0, w);
  putBe32(head, 4, h);
  head.set([8, channels === 4 ? 6 : 0, 0, 0, 0], 8);
  chunk("IHDR", head);
  chunk("IDAT", deflated);
  chunk("IEND", new Uint8Array(0));
  return out;
}

/** What a tile's PNG file holds before the inflate: its size, channels and deflated rows; null for another kind. */
export function pngParts(
  file: Uint8Array,
): { w: number; h: number; channels: 1 | 4; deflated: Uint8Array } | null {
  if (file.length < 33 || PNG_SIGNATURE.some((b, i) => file[i] !== b)) return null;
  let w = 0,
    h = 0,
    channels: 1 | 4 | null = null;
  const data: Array<Uint8Array> = [];
  for (let at = 8; at + 12 <= file.length;) {
    const size = be32At(file, at);
    const name = String.fromCharCode(file[at + 4]!, file[at + 5]!, file[at + 6]!, file[at + 7]!);
    const body = file.subarray(at + 8, at + 8 + size);
    if (name === "IHDR") {
      w = be32At(body, 0);
      h = be32At(body, 4);
      channels = body[8] === 8 && body[9] === 6 ? 4 : body[8] === 8 && body[9] === 0 ? 1 : null;
    } else if (name === "IDAT") data.push(body);
    at += 12 + size;
  }
  if (channels === null || w <= 0 || h <= 0 || data.length === 0) return null;
  const deflated = new Uint8Array(data.reduce((n, d) => n + d.length, 0));
  let at = 0;
  for (const d of data) {
    deflated.set(d, at);
    at += d.length;
  }
  return { w, h, channels, deflated };
}

/** A tile's pixels from its inflated rows (`pngRows`, back); null for a filter this never writes. */
export function pngPixels(
  rows: Uint8Array,
  w: number,
  h: number,
  channels: 1 | 4,
): Uint8Array | null {
  const line = w * channels;
  if (rows.length !== h * (line + 1)) return null;
  const out = new Uint8Array(h * line);
  for (let y = 0; y < h; y++) {
    const o = y * (line + 1);
    const i = y * line;
    const filter = rows[o];
    if (filter !== 0 && filter !== 1) return null;
    for (let x = 0; x < line; x++) {
      const left = filter === 1 && x >= channels ? out[i + x - channels]! : 0;
      out[i + x] = (rows[o + 1 + x]! + left) & 255;
    }
  }
  return out;
}
