/**
 * A design's own fonts by hand: a font file is read for what it is called and how heavy it is,
 * put among the design's files and said to every page by one `@font-face` in the theme file
 * (`shared/design/fonts.ts` writes it, the one place that does). Whoever brings a font, a file
 * dropped on the canvas, the Font list's "Add a font", a page read from the web, comes here.
 */
import { THEME_FILE } from "@t3tools/shared/design/format";
import {
  addFontFace,
  FONT_BYTES_MOST,
  FONT_FILE,
  fontNamed,
  fontTooLarge,
  isFontBytes,
  readFontTables,
  removeFontFamily,
  sfntTables,
  woff2Tables,
  woffTables,
  type FontNamed,
} from "@t3tools/shared/design/fonts";
import type { DesignToken } from "@t3tools/shared/design/model";

import type { DesignSessionStore } from "../designSession";

export const isFontFile = (file: { readonly name: string }) => FONT_FILE.test(file.name);

/** Whether a file nobody knows by its name is a font all the same: its first bytes say. */
export const isFontByBytes = async (file: File): Promise<boolean> =>
  isFontBytes(new Uint8Array(await file.slice(0, 4).arrayBuffer()));

/** The font files a picker offers. */
export const FONT_ACCEPT = ".woff2,.woff,.ttf,.otf";

const unpack = async (bytes: Uint8Array, format: string): Promise<Uint8Array> =>
  new Uint8Array(
    await new Response(
      new Blob([bytes as BlobPart])
        .stream()
        // "brotli" is a format newer browsers unpack; where one does not, the read below fails
        // and the font is called by its file's name.
        .pipeThrough(new DecompressionStream(format as CompressionFormat)),
    ).arrayBuffer(),
  );

/**
 * What a font file says of itself; by its file's name where its tables cannot be read. Null for
 * a file whose first bytes are no font's, whatever it is named.
 */
export async function readFontFile(file: File): Promise<FontNamed | null> {
  const wanted = new Set(["name", "OS/2", "fvar"]);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isFontBytes(bytes)) return null;
  try {
    const tables = new Map<string, Uint8Array>();
    const plain = sfntTables(bytes);
    const woff = plain === null ? woffTables(bytes) : null;
    const woff2 = plain === null && woff === null ? woff2Tables(bytes) : null;
    for (const [tag, at] of plain ?? []) {
      if (wanted.has(tag)) tables.set(tag, bytes.subarray(at.offset, at.offset + at.length));
    }
    for (const [tag, at] of woff ?? []) {
      if (!wanted.has(tag)) continue;
      const stored = bytes.subarray(at.offset, at.offset + at.stored);
      tables.set(tag, at.stored < at.length ? await unpack(stored, "deflate") : stored);
    }
    if (woff2 !== null) {
      const { offset, length } = woff2.packed;
      const data = await unpack(bytes.subarray(offset, offset + length), "brotli");
      for (const [tag, at] of woff2.tables) {
        if (wanted.has(tag)) tables.set(tag, data.subarray(at.offset, at.offset + at.length));
      }
    }
    return readFontTables((tag) => tables.get(tag) ?? null) ?? fontNamed(file.name);
  } catch {
    return fontNamed(file.name);
  }
}

/**
 * Puts a font into the design: its file among the design's, its face in the theme file. Answers
 * its family, or null when it was refused (too large: said to the person in a plain sentence).
 */
export async function addDesignFont(store: DesignSessionStore, file: File): Promise<string | null> {
  if (file.size > FONT_BYTES_MOST) {
    store.getState().say(fontTooLarge(file.name, file.size));
    return null;
  }
  const named = await readFontFile(file);
  if (named === null) {
    store
      .getState()
      .say(`${file.name} is not a font: a design takes .woff2, .woff, .ttf and .otf files.`);
    return null;
  }
  let asset: string;
  try {
    asset = await store.getState().putAsset(file);
  } catch {
    // The Mate is away, or the person may only look: said, never silent.
    store.getState().say(`${file.name} could not be put into the design.`);
    return null;
  }
  // A change of files alone answers nothing (`changeDesign` answers a screen's edit): the face
  // is written unless the person may no longer edit, which the session says itself.
  if (!store.getState().mayEdit) return null;
  store.getState().changeDesign({
    files: [
      {
        file: THEME_FILE,
        apply: (text) => addFontFace(text ?? "", { ...named, file: asset }),
        refused: "The font could not be added to the theme.",
      },
    ],
  });
  return named.family;
}

/** Takes a family out of the design's fonts: its faces leave the theme file, in one change. */
export function removeDesignFont(store: DesignSessionStore, family: string) {
  store.getState().changeDesign({
    files: [
      {
        file: THEME_FILE,
        apply: (text) => removeFontFamily(text ?? "", family).theme,
        refused: "The font could not be taken out of the theme.",
      },
    ],
  });
}

/**
 * What text set in a family shows in once the family is gone: the next font of the variable that
 * lists it first (`--font-display: "Inter", Georgia, serif` falls back to Georgia), else the
 * browser's own.
 */
export function fallbackOf(family: string, tokens: ReadonlyArray<DesignToken>): string {
  for (const token of tokens) {
    if (token.kind !== "font") continue;
    const [first, next] = token.value
      .split(",")
      .map((each) => each.trim().replace(/^(["'])(.*)\1$/u, "$2"));
    if (first === family && next !== undefined && next !== "") return next;
  }
  return "the browser's own font";
}

/** The name a design's family is loaded under into this app, to draw its sample in a list. */
export const sampleFamily = (family: string) => `mate design ${family}`;
