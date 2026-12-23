/**
 * A design's own fonts: font files in its `assets/`, each said to the page by one `@font-face`
 * in `theme.css`. This is the one place that writes and reads those rules, whoever brings the
 * font (a file dropped on the canvas, a page read from the web), so a family is written once and
 * several weights of it stand as one family.
 *
 * What a font is called and how heavy it is are read from the file itself (its `name`, `OS/2` and
 * `fvar` tables); where the file cannot be read, its file name says it (`Inter-SemiBold.woff2`).
 */

/** The font files a design takes. */
export const FONT_FILE = /\.(woff2|woff|ttf|otf)$/iu;

/** The most a font file may weigh: it is loaded by every page that shows the design. */
export const FONT_BYTES_MOST = 2 * 1024 * 1024;

/** What is said to a person whose font is too large. */
export const fontTooLarge = (name: string, bytes: number): string =>
  `${name} is ${(bytes / 1024 / 1024).toFixed(1)} MB. A design takes fonts up to 2 MB: every page that shows it loads them.`;

export interface FontNamed {
  readonly family: string;
  /** `400`, or a variable font's range: `100 900`. */
  readonly weight: string;
  readonly style: "normal" | "italic";
}

/** One `@font-face` of a design: a family's file for one weight and style. */
export interface DesignFontFace extends FontNamed {
  /** The file among the design's own: `assets/Inter-SemiBold.woff2`. */
  readonly file: string;
  /**
   * The letters this file holds, where a weight comes in several files (`U+0000-00FF`, a page's
   * latin and latin-ext subsets): `unicode-range` as written. Absent: the whole font.
   */
  readonly range?: string;
}

// ── From the file's name ───────────────────────────────────────────────────────────────────────

const WEIGHT_WORDS: ReadonlyArray<readonly [RegExp, number]> = [
  [/(?:extra|ultra)[-_ ]?light/iu, 200],
  [/(?:extra|ultra)[-_ ]?bold/iu, 800],
  [/(?:semi|demi)[-_ ]?bold/iu, 600],
  [/thin|hairline/iu, 100],
  [/light/iu, 300],
  [/medium/iu, 500],
  [/black|heavy/iu, 900],
  [/bold/iu, 700],
  [/regular|normal|book|roman/iu, 400],
];

/** The words a font file's name ends in that say how it is cut, never what it is called. */
const CUT_WORDS =
  /extra|ultra|semi|demi|thin|hairline|light|regular|normal|book|roman|medium|bold|black|heavy|italic|oblique|[1-9]00/giu;

/**
 * A font by its file's name alone: `Inter-SemiBoldItalic.woff2` is Inter, 600, italic, and
 * `Open_Sans-Bold.ttf` is Open Sans, 700.
 */
export const fontNamed = (fileName: string): FontNamed => {
  const words = fileName
    .replace(/^.*\//u, "")
    .replace(FONT_FILE, "")
    .replace(/[-_ ]?(?:variable(?:font)?|vf)(?:[-_ ]?wght)?$/iu, "")
    .split(/[-_ ]+/u)
    .filter((word) => word !== "");
  // The last words say the cut; the first word is always part of the name.
  let named = words.length;
  while (named > 1 && words[named - 1]!.replace(CUT_WORDS, "") === "") named -= 1;
  const said = words.slice(named).join(" ");
  const weight =
    /[1-9]00/u.exec(said)?.[0] ?? WEIGHT_WORDS.find(([cut]) => cut.test(said))?.[1] ?? 400;
  // One word holds its own breaks (`SourceSerif`); several are apart already (`KaTeX_Main`).
  const family =
    named === 1
      ? (words[0] ?? "").replace(/([a-z])([A-Z])/gu, "$1 $2")
      : words.slice(0, named).join(" ");
  return {
    family: family === "" ? "Font" : family,
    weight: String(weight),
    style: /italic|oblique/iu.test(said) ? "italic" : "normal",
  };
};

// ── From the file itself ───────────────────────────────────────────────────────────────────────

const u16 = (bytes: Uint8Array, at: number) => (bytes[at]! << 8) | bytes[at + 1]!;
const u32 = (bytes: Uint8Array, at: number) =>
  ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0;
const tagAt = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!);

/** Whether a file is a font by its first bytes (TrueType, OpenType, WOFF, WOFF2), whatever it is named. */
export const isFontBytes = (bytes: Uint8Array): boolean => {
  if (bytes.length < 4) return false;
  const tag = tagAt(bytes, 0);
  return (
    u32(bytes, 0) === 0x00010000 ||
    tag === "OTTO" ||
    tag === "true" ||
    tag === "wOFF" ||
    tag === "wOF2"
  );
};

/** Where each table of a TrueType or OpenType file stands; null for another kind of file. */
export const sfntTables = (
  bytes: Uint8Array,
): ReadonlyMap<string, { readonly offset: number; readonly length: number }> | null => {
  if (bytes.length < 12) return null;
  const kind = u32(bytes, 0);
  if (kind !== 0x00010000 && tagAt(bytes, 0) !== "OTTO" && tagAt(bytes, 0) !== "true") return null;
  const tables = new Map<string, { offset: number; length: number }>();
  for (let at = 12, n = u16(bytes, 4); n > 0 && at + 16 <= bytes.length; n -= 1, at += 16) {
    tables.set(tagAt(bytes, at), { offset: u32(bytes, at + 8), length: u32(bytes, at + 12) });
  }
  return tables;
};

/**
 * Where each table of a WOFF file stands, as stored: deflated when `stored` is less than
 * `length`. null for another kind of file.
 */
export const woffTables = (
  bytes: Uint8Array,
): ReadonlyMap<
  string,
  { readonly offset: number; readonly stored: number; readonly length: number }
> | null => {
  if (bytes.length < 44 || tagAt(bytes, 0) !== "wOFF") return null;
  const tables = new Map<string, { offset: number; stored: number; length: number }>();
  for (let at = 44, n = u16(bytes, 12); n > 0 && at + 20 <= bytes.length; n -= 1, at += 20) {
    tables.set(tagAt(bytes, at), {
      offset: u32(bytes, at + 4),
      stored: u32(bytes, at + 8),
      length: u32(bytes, at + 12),
    });
  }
  return tables;
};

/** WOFF2's known table tags, by the number its directory names them with. */
const WOFF2_TAGS =
  "cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill"
    .match(/.{4} ?/gu)!
    .map((tag) => tag.slice(0, 4));

/**
 * A WOFF2 file's tables as they stand in its data once that is unpacked (Brotli), and where the
 * packed data is. null for another kind of file, or a collection of several fonts.
 */
export const woff2Tables = (
  bytes: Uint8Array,
): {
  readonly packed: { readonly offset: number; readonly length: number };
  readonly tables: ReadonlyMap<string, { readonly offset: number; readonly length: number }>;
} | null => {
  if (bytes.length < 48 || tagAt(bytes, 0) !== "wOF2" || tagAt(bytes, 4) === "ttcf") return null;
  const tables = new Map<string, { offset: number; length: number }>();
  let at = 48;
  let offset = 0;
  const base128 = (): number => {
    let value = 0;
    for (let n = 0; n < 5; n += 1) {
      const byte = bytes[at++]!;
      value = (value << 7) | (byte & 0x7f);
      if ((byte & 0x80) === 0) break;
    }
    return value >>> 0;
  };
  for (let n = u16(bytes, 12); n > 0 && at < bytes.length; n -= 1) {
    const flags = bytes[at++]!;
    const known = flags & 0x3f;
    const tag = known === 63 ? tagAt(bytes, (at += 4) - 4) : WOFF2_TAGS[known]!;
    const version = flags >> 6;
    const length = base128();
    // glyf and loca are stored changed by default, hmtx when it says so: their stored length differs.
    const changed = tag === "glyf" || tag === "loca" ? version !== 3 : version !== 0;
    const stored = changed ? base128() : length;
    tables.set(tag, { offset, length: stored });
    offset += stored;
  }
  return { packed: { offset: at, length: u32(bytes, 20) }, tables };
};

const utf16 = (bytes: Uint8Array) => {
  let out = "";
  for (let at = 0; at + 1 < bytes.length; at += 2) out += String.fromCharCode(u16(bytes, at));
  return out;
};

/**
 * What a font says of itself, from its tables: its family (the typographic one where it names
 * one, so the weights of a family share it), its weight (a variable font's whole range) and
 * whether it is italic. null where it has no name.
 */
export const readFontTables = (table: (tag: string) => Uint8Array | null): FontNamed | null => {
  const name = table("name");
  if (name === null || name.length < 6) return null;
  const strings = u16(name, 4);
  let family: { readonly id: number; readonly words: string } | null = null;
  let slanted = false;
  for (let at = 6, n = u16(name, 2); n > 0 && at + 12 <= name.length; n -= 1, at += 12) {
    const platform = u16(name, at);
    const id = u16(name, at + 6);
    const names = id === 1 || id === 16;
    // Its style in words (2, 17): "Bold Italic" says italic where the file's flags do not.
    const styles = id === 2 || id === 17;
    if ((!names && !styles) || (platform !== 3 && platform !== 0 && platform !== 1)) continue;
    const raw = name.subarray(
      strings + u16(name, at + 10),
      strings + u16(name, at + 10) + u16(name, at + 8),
    );
    const words = (platform === 1 ? String.fromCharCode(...raw) : utf16(raw)).trim();
    if (styles) {
      slanted ||= /italic|oblique/iu.test(words);
      continue;
    }
    // The typographic family (16) says more than the legacy one (1), which names each weight apart.
    if (words !== "" && (family === null || id > family.id)) family = { id, words };
  }
  if (family === null) return null;
  const os2 = table("OS/2");
  const fvar = table("fvar");
  let weight = os2 !== null && os2.length >= 6 ? String(u16(os2, 4)) : "400";
  if (fvar !== null && fvar.length >= 16) {
    const size = u16(fvar, 10);
    for (
      let at = u16(fvar, 4), n = u16(fvar, 8);
      n > 0 && at + 16 <= fvar.length;
      n -= 1, at += size
    ) {
      if (tagAt(fvar, at) !== "wght") continue;
      // Fixed 16.16: its whole part is the weight.
      weight = `${String(u16(fvar, at + 4))} ${String(u16(fvar, at + 12))}`;
    }
  }
  const italic = slanted || (os2 !== null && os2.length >= 64 && (u16(os2, 62) & 1) === 1);
  return { family: family.words, weight, style: italic ? "italic" : "normal" };
};

// ── In theme.css ───────────────────────────────────────────────────────────────────────────────

const FACE = /@font-face\s*\{[^}]*\}\s*/gu;
const declared = (rule: string, property: string) =>
  new RegExp(`${property}\\s*:\\s*([^;}]+)`, "iu").exec(rule)?.[1]?.trim() ?? null;
const unquoted = (value: string) => value.replace(/^(["'])(.*)\1$/su, "$2");

const readFace = (rule: string): DesignFontFace | null => {
  const family = declared(rule, "font-family");
  const file = /url\(\s*(["']?)([^"')]+)\1\s*\)/iu.exec(declared(rule, "src") ?? "")?.[2] ?? null;
  // Only a file of the design's own: a face that loads from the web is not one of its fonts.
  if (family === null || file === null || /^(?:[a-z][a-z0-9+.-]*:|\/)/iu.test(file)) return null;
  const range = declared(rule, "unicode-range");
  return {
    family: unquoted(family),
    weight: declared(rule, "font-weight") ?? "400",
    style: declared(rule, "font-style") === "italic" ? "italic" : "normal",
    file: file.replace(/^\.\//u, ""),
    ...(range === null ? {} : { range }),
  };
};

/** The design's own fonts as `theme.css` says them, in the file's order. */
export const fontFaces = (theme: string): ReadonlyArray<DesignFontFace> =>
  (theme.match(FACE) ?? []).flatMap((rule) => {
    const face = readFace(rule);
    return face === null ? [] : [face];
  });

const FORMATS: Readonly<Record<string, string>> = {
  woff2: "woff2",
  woff: "woff",
  ttf: "truetype",
  otf: "opentype",
};

const faceRule = (face: DesignFontFace): string => {
  const format = FORMATS[FONT_FILE.exec(face.file)?.[1]?.toLowerCase() ?? ""];
  return `@font-face {\n  font-family: "${face.family.replace(/"/gu, "")}";\n  src: url("${face.file}")${format === undefined ? "" : ` format("${format}")`};\n  font-weight: ${face.weight};\n  font-style: ${face.style};\n  font-display: swap;${face.range === undefined ? "" : `\n  unicode-range: ${face.range};`}\n}\n`;
};

/**
 * `theme.css` with a font's face in it: in place of the one it already has for that family,
 * weight, style and range of letters, else after the family's others, else before everything but the `@import`s
 * (which CSS wants first). Several weights of a family are several faces of one family name.
 */
export const addFontFace = (theme: string, face: DesignFontFace): string => {
  const rule = faceRule(face);
  let same: { readonly at: number; readonly length: number } | null = null;
  let afterFamily = -1;
  for (const match of theme.matchAll(FACE)) {
    const read = readFace(match[0]);
    if (read === null || read.family !== face.family) continue;
    afterFamily = match.index + match[0].length;
    if (read.weight === face.weight && read.style === face.style && read.range === face.range) {
      same = { at: match.index, length: match[0].length };
    }
  }
  if (same !== null) return theme.slice(0, same.at) + rule + theme.slice(same.at + same.length);
  let at = afterFamily;
  if (at < 0) {
    at = 0;
    // A quoted address may hold semicolons of its own (Google's `wght@400;600`).
    for (const match of theme.matchAll(
      /@import\s+(?:url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)|"[^"]*"|'[^']*')[^;]*;[^\S\n]*\n?/gu,
    ))
      at = match.index + match[0].length;
  }
  return theme.slice(0, at) + rule + theme.slice(at);
};

/** `theme.css` without a family's faces, and the files they named. */
export const removeFontFamily = (
  theme: string,
  family: string,
): { readonly theme: string; readonly files: ReadonlyArray<string> } => {
  const files: string[] = [];
  const without = theme.replace(FACE, (rule) => {
    const face = readFace(rule);
    if (face === null || face.family !== family) return rule;
    files.push(face.file);
    return "";
  });
  return { theme: without, files };
};

/** The design's font families with their weights, as a list of fonts shows them. */
export const fontFamilies = (
  theme: string,
): ReadonlyArray<{ readonly family: string; readonly weights: ReadonlyArray<string> }> => {
  const families = new Map<string, string[]>();
  for (const face of fontFaces(theme)) {
    // A weight in several files (subsets of its letters) is one weight; its styles are its own.
    const weights = families.get(face.family) ?? [];
    families.set(face.family, weights.includes(face.weight) ? weights : [...weights, face.weight]);
  }
  return [...families].map(([family, weights]) => ({ family, weights }));
};

/**
 * A font variable's value once a font is picked for it. Another variable picked
 * (`var(--font-display)`) is the whole value: this one follows that one. A family takes the
 * first place, and what stood behind the first font stays behind it: the text still falls back
 * as the design said (`"Iowan Old Style", Georgia, serif` with Lora is `"Lora", Georgia, serif`).
 */
export const fontStackWith = (stack: string, picked: string): string => {
  if (picked.trim().startsWith("var(")) return picked.trim();
  const bare = (family: string) =>
    family
      .trim()
      .replace(/^(["'])(.*)\1$/u, "$2")
      .toLowerCase();
  const behind = stack.trim().startsWith("var(")
    ? []
    : stack
        .split(",")
        .slice(1)
        .map((family) => family.trim())
        .filter((family) => family !== "" && bare(family) !== bare(picked));
  return [picked.trim(), ...behind].join(", ");
};
