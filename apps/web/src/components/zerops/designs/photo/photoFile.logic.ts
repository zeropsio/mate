/**
 * A photo's files as the design sees them, apart from the editor: which photo a page's picture is,
 * which files are its tiles, and its flat picture as it leaves the design without its state. The
 * canvas loads these; the rest of a photo's folder is the editor's (`photoFolder.logic`). Pure.
 */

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

/**
 * What a page draws for a photo's state it names but this Mate does not hold yet (a colleague's
 * Done, whose file comes with the design's save): the newest older state of the same photo held
 * here, else the picture the photo was made of, so a picture that stood never goes blank. Null for
 * any other file, and where the photo has nothing here: a new picture waits as before.
 */
export function standInFor(file: string, held: Iterable<string>): string | null {
  const place = photoPlaceOf(file);
  if (place === null || place.state === null) return null;
  let older: { readonly file: string; readonly state: number } | null = null;
  let source: string | null = null;
  for (const one of held) {
    const other = photoPlaceOf(one);
    if (other?.folder !== place.folder) continue;
    if (other.state === null) source = one;
    else if (other.state < place.state && (older === null || other.state > older.state))
      older = { file: one, state: other.state };
  }
  return older?.file ?? source;
}

/** A photo's tile: no picture a person picks, only its editor reads it. */
export const isPhotoTile = (file: string) => /\.photo\/t-[0-9a-f]+\.png$/u.test(file);

// ── The state in its flat picture ─────────────────────────────────────────────────────────────
// A WebP file is a RIFF list of chunks (Google's WebP container). Its extended form (`VP8X`) may
// hold chunks of any other name after the picture, which decoders skip; a photo's state is one,
// `MPHO`, its UTF-8 JSON.

export const STATE_CHUNK = "MPHO";
const ascii = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!);
export const u32 = (bytes: Uint8Array, at: number) =>
  (bytes[at]! | (bytes[at + 1]! << 8) | (bytes[at + 2]! << 16) | (bytes[at + 3]! << 24)) >>> 0;
export const putU32 = (bytes: Uint8Array, at: number, v: number) => {
  bytes[at] = v & 255;
  bytes[at + 1] = (v >>> 8) & 255;
  bytes[at + 2] = (v >>> 16) & 255;
  bytes[at + 3] = (v >>> 24) & 255;
};

export function chunksOf(
  webp: Uint8Array,
): Array<{ name: string; at: number; size: number }> | null {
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
