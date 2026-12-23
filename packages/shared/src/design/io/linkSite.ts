/**
 * A design at a public link (`hqArtifacts`): the folder `siteFiles` makes, as a link takes it. A
 * link's page loads nothing but the link's own files, at most 200 of them and 20 MiB together, and
 * refuses some kinds of file outright (`.ttf`, `.otf`). So a font goes as a file of its own: a woff2
 * or woff as it is, a TrueType or OpenType one as the woff it packs into (`sfntToWoff`), so the
 * design opens at its link in its own faces. Whatever a screen loads from another site does not
 * show: said before the press (`linkLeaves`); the folder is made fit when it is sent (`siteForLink`).
 */
import { zlibSync } from "fflate";

/** HQ's bounds on one link (`mate-hq spec/artifacts.md`). */
export const LINK_FILES_MAX = 200;
export const LINK_BYTES_MAX = 20 * 1024 * 1024;

type FontKind = "woff2" | "woff" | "ttf" | "otf" | "unknown";

/** A font's kind by its first bytes, whatever its name or type said. */
function fontKindOfBytes(bytes: Uint8Array): FontKind {
  const head = String.fromCharCode(...bytes.subarray(0, 4));
  if (head === "wOF2") return "woff2";
  if (head === "wOFF") return "woff";
  if (head === "OTTO") return "otf";
  if (head === "\u0000\u0001\u0000\u0000" || head === "true") return "ttf";
  return "unknown";
}

/** What a screen loads from another site: a picture, a style sheet, a font, an import. */
const OUTSIDE_LOADS = [
  /\bsrc\s*=\s*["']?https?:\/\//giu,
  /\burl\(\s*["']?https?:\/\//giu,
  // An import by `url(…)` is the line above's.
  /@import\s+["']https?:\/\//giu,
  /<link\b[^>]*\bhref\s*=\s*["']?https?:\/\//giu,
];

const outsideLoadsIn = (text: string) =>
  OUTSIDE_LOADS.reduce((count, pattern) => count + (text.match(pattern)?.length ?? 0), 0);

/** What a design's link leaves out, as the person is told before they make it; its fonts all come. */
export interface LinkLeaves {
  /** How many things its screens load from other sites, which show nowhere at a link. */
  readonly outside: number;
  /** How many of its screens hold a form: a form sends nothing there, as in Play. */
  readonly forms: number;
}

/** What a link of the design leaves out, from its screens' texts. */
export function linkLeaves(texts: Iterable<string>): LinkLeaves {
  let outside = 0;
  let forms = 0;
  for (const text of texts) {
    outside += outsideLoadsIn(text);
    if (/<form\b/iu.test(text)) forms += 1;
  }
  return { outside, forms };
}

/** A number of bytes rounded up to a whole four, as sfnt and woff tables are laid. */
const padded = (length: number) => (length + 3) & ~3;

/**
 * A TrueType or OpenType font as WOFF 1.0 (W3C): the same tables, each deflated (zlib) where that
 * makes it smaller and kept as it is where not, behind a 44-byte header and a directory of 20 bytes
 * a table, sorted by tag. Null for bytes that are no sfnt.
 */
export function sfntToWoff(sfnt: Uint8Array): Uint8Array | null {
  if (sfnt.byteLength < 12) return null;
  const font = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  const flavor = font.getUint32(0);
  // 1.0 (TrueType), "OTTO" (OpenType with CFF), "true" (Apple's TrueType).
  if (flavor !== 0x00010000 && flavor !== 0x4f54544f && flavor !== 0x74727565) return null;
  const count = font.getUint16(4);
  if (12 + count * 16 > sfnt.byteLength) return null;
  const tables: Array<{ tag: number; checksum: number; data: Uint8Array; packed: Uint8Array }> = [];
  for (let at = 0; at < count; at++) {
    const record = 12 + at * 16;
    const offset = font.getUint32(record + 8);
    const length = font.getUint32(record + 12);
    if (offset + length > sfnt.byteLength) return null;
    const data = sfnt.subarray(offset, offset + length);
    const deflated = zlibSync(data, { level: 9 });
    tables.push({
      tag: font.getUint32(record),
      checksum: font.getUint32(record + 4),
      data,
      packed: deflated.byteLength < data.byteLength ? deflated : data,
    });
  }
  tables.sort((one, other) => one.tag - other.tag);
  const header = 44 + count * 20;
  const total = tables.reduce((sum, table) => sum + padded(table.packed.byteLength), header);
  const woff = new Uint8Array(total);
  const out = new DataView(woff.buffer);
  out.setUint32(0, 0x774f4646); // "wOFF"
  out.setUint32(4, flavor);
  out.setUint32(8, total);
  out.setUint16(12, count);
  out.setUint32(
    16,
    tables.reduce((sum, table) => sum + padded(table.data.byteLength), 12 + count * 16),
  );
  out.setUint16(20, 1);
  // No metadata and no private block: their offsets and lengths stay 0.
  let offset = header;
  tables.forEach((table, at) => {
    const entry = 44 + at * 20;
    out.setUint32(entry, table.tag);
    out.setUint32(entry + 4, offset);
    out.setUint32(entry + 8, table.packed.byteLength);
    out.setUint32(entry + 12, table.data.byteLength);
    out.setUint32(entry + 16, table.checksum);
    woff.set(table.packed, offset);
    offset += padded(table.packed.byteLength);
  });
  return woff;
}

/** A font's bytes as a link takes them, and their kind; null for none it can carry. */
function fontFile(
  data: Uint8Array | null,
): { readonly kind: "woff2" | "woff"; readonly bytes: Uint8Array } | null {
  if (data === null) return null;
  const kind = fontKindOfBytes(data);
  if (kind === "woff2" || kind === "woff") return { kind, bytes: data };
  if (kind === "unknown") return null;
  const woff = sfntToWoff(data);
  return woff === null ? null : { kind: "woff", bytes: woff };
}

/** A data address's bytes: base64 or escaped words. Null where it reads as neither. */
function dataBytes(base64: boolean, payload: string): Uint8Array | null {
  try {
    if (!base64) return new TextEncoder().encode(decodeURIComponent(payload));
    const binary = atob(payload.replace(/\s+/gu, ""));
    const bytes = new Uint8Array(binary.length);
    for (let at = 0; at < binary.length; at++) bytes[at] = binary.charCodeAt(at);
    return bytes;
  } catch {
    return null;
  }
}

const FONT_FACE = /@font-face\s*\{[^}]*\}/giu;
const DATA_URL = /url\(\s*(["']?)data:[^;,)"']*((?:;[^;,)"']*)*?)(;base64)?,([^)"']*)\1\s*\)/giu;

/**
 * The folder as a link takes it: each font inside a page's style moved to a file of its own, a
 * woff2 or woff as it is and a TrueType or OpenType one as its woff (`sfntToWoff`), the same font in
 * every page once; one that is none of those has its whole `@font-face` dropped, so the visitor's
 * own font stands in. And whether it fits a link (`over`).
 */
export function siteForLink(site: ReadonlyMap<string, Uint8Array>): {
  readonly files: ReadonlyMap<string, Uint8Array>;
  /** How many of the design's fonts stayed behind. */
  readonly dropped: number;
  readonly over: "files" | "size" | null;
} {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const files = new Map(site);
  // Each font once, under a name of its place: the same font in every page is one file.
  const fonts = new Map<string, string>();
  const droppedFonts = new Set<string>();
  for (const [path, bytes] of site) {
    if (!path.endsWith(".html")) continue;
    const text = decoder.decode(bytes);
    const fitted = text.replace(FONT_FACE, (rule) => {
      let keeps = true;
      const moved = rule.replace(DATA_URL, (whole, _quote, _rest, base64, payload) => {
        let file = fonts.get(whole);
        if (file === undefined) {
          const font = fontFile(dataBytes(base64 !== undefined, payload as string));
          if (font === null) {
            keeps = false;
            droppedFonts.add(whole);
            return whole;
          }
          file = `assets/font-${String(fonts.size + 1)}.${font.kind}`;
          fonts.set(whole, file);
          files.set(file, font.bytes);
        }
        return `url("${file}")`;
      });
      return keeps ? moved : "";
    });
    if (fitted !== text) files.set(path, encoder.encode(fitted));
  }
  let size = 0;
  for (const bytes of files.values()) size += bytes.byteLength;
  return {
    files,
    dropped: droppedFonts.size,
    over: files.size > LINK_FILES_MAX ? "files" : size > LINK_BYTES_MAX ? "size" : null,
  };
}

/**
 * The design's state as a link's version says it: its files by their revisions, in one short name,
 * so a link made before a change reads as changed since and offers Update.
 */
export function designLinkVersion(revisions: Iterable<readonly [string, string]>): string {
  const said = [...revisions]
    .map(([file, revision]) => `${file}\u0000${revision}`)
    .toSorted()
    .join("\u0001");
  // FNV-1a, twice over with two seeds: a change anywhere changes it, and it stays short.
  let one = 0x811c9dc5;
  let two = 0x01000193;
  for (let at = 0; at < said.length; at++) {
    const code = said.charCodeAt(at);
    one = Math.imul(one ^ code, 0x01000193) >>> 0;
    two = Math.imul(two ^ code, 0x811c9dc5) >>> 0;
  }
  return `${one.toString(16).padStart(8, "0")}${two.toString(16).padStart(8, "0")}`;
}
