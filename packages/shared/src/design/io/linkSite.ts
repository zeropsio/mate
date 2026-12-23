/**
 * A design at a public link (`hqArtifacts`): the folder `siteFiles` makes, as a link takes it. A
 * link's page loads nothing but the link's own files, at most 200 of them and 20 MiB together, and
 * refuses some kinds of file outright (`.ttf`, `.otf`). So a font goes as a file of its own, woff2 or
 * woff, and any other font is left for the visitor's own; whatever a screen loads from another site
 * does not show. What will not come along is said before the press, from the design's own files
 * (`linkLeaves`); the folder is made fit for the link when it is sent (`siteForLink`).
 */

/** HQ's bounds on one link (`mate-hq spec/artifacts.md`). */
export const LINK_FILES_MAX = 200;
export const LINK_BYTES_MAX = 20 * 1024 * 1024;

type FontKind = "woff2" | "woff" | "ttf" | "otf" | "unknown";

/** The one rule: the fonts a link carries as its own files. */
const linkTakesFont = (kind: FontKind) => kind === "woff2" || kind === "woff";

const FONT_EXTENSIONS: Readonly<Record<string, FontKind>> = {
  woff2: "woff2",
  woff: "woff",
  ttf: "ttf",
  otf: "otf",
};

/** A font file's kind by its name; null for a file that is no font. */
function fontKindOfName(file: string): FontKind | null {
  const extension = /\.([a-z0-9]+)$/iu.exec(file)?.[1]?.toLowerCase();
  return extension === undefined ? null : (FONT_EXTENSIONS[extension] ?? null);
}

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

/** What a design's link leaves out, as the person is told before they make it. */
export interface LinkLeaves {
  /** The design's fonts a link refuses, by file name: the visitor's own font stands in. */
  readonly fonts: ReadonlyArray<string>;
  /** How many things its screens load from other sites, which show nowhere at a link. */
  readonly outside: number;
}

/** What a link of the design leaves out: from its own files' names and its texts. */
export function linkLeaves(input: {
  readonly assets: Iterable<string>;
  readonly texts: Iterable<string>;
}): LinkLeaves {
  const fonts: string[] = [];
  for (const file of input.assets) {
    const kind = fontKindOfName(file);
    if (kind !== null && !linkTakesFont(kind)) fonts.push(file.split("/").at(-1) ?? file);
  }
  let outside = 0;
  for (const text of input.texts) outside += outsideLoadsIn(text);
  return { fonts, outside };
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
 * The folder as a link takes it: each font inside a page's style moved to a file of its own when a
 * link carries its kind, and its whole `@font-face` dropped when not, so the visitor's own font
 * stands in; and whether it fits a link (`over`).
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
        const data = dataBytes(base64 !== undefined, payload as string);
        const kind = data === null ? "unknown" : fontKindOfBytes(data);
        if (data === null || !linkTakesFont(kind)) {
          keeps = false;
          droppedFonts.add(whole);
          return whole;
        }
        let file = fonts.get(whole);
        if (file === undefined) {
          file = `assets/font-${String(fonts.size + 1)}.${kind}`;
          fonts.set(whole, file);
          files.set(file, data);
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
