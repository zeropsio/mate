/**
 * A whole design as one file (`Docs.mate`): a zip of its folder as it stands, with `mate-design.json`
 * beside the files saying what it is called and which of them are texts. What another project, in
 * this account or any other, makes the same design from: the project it came from is not there to
 * ask, so the file stands alone (`standingAlone`).
 */
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";

import { NAMESPACE_RESET } from "../compose.ts";
import { MANIFEST_FILE, readManifest, THEME_FILE, writeManifest } from "../format.ts";
import { handedLibraryFiles } from "./handedOn.ts";

/** What the file's name ends with. */
export const MATE_FILE_END = ".mate";
/** Beside the design's own files: its name, which of them are texts, and how much stayed behind. */
const CONTENTS_FILE = "mate-design.json";
/** What a file cut short, or none of ours, says. */
const NOT_WHOLE = "That is no design from Mate, or it is cut short.";

/** A design's files by their names in it: its texts, and its pictures, films and fonts. */
export interface DesignFiles {
  readonly texts: ReadonlyMap<string, string>;
  readonly assets: ReadonlyMap<string, Uint8Array>;
}

/** `theme` with another added: the added one's imports first, as CSS needs them, then the rest. */
export function joinTheme(theme: string | null, added: string): string {
  if (theme === null || theme.trim() === "") return added;
  const imports = added.match(/^@import[^\n]*\n?/gmu) ?? [];
  const rest = added.replace(/^@import[^\n]*\n?/gmu, "").trim();
  const fresh = imports.filter((line) => !theme.includes(line.trim()));
  return `${fresh.join("")}${theme.trimEnd()}\n\n${rest}\n`;
}

/**
 * A design's text naming other files than it did, by old name and new: as a page names its
 * pictures, from its own folder (`assets/tea.jpg`, `./assets/tea.jpg`, its spaces escaped), never
 * the end of another site's address.
 */
export function namingFiles(text: string, names: ReadonlyMap<string, string>): string {
  const written = new Map(
    [...names].flatMap(([from, to]) =>
      from === to ? [] : [...new Set([from, encodeURI(from)])].map((name) => [name, to] as const),
    ),
  );
  if (written.size === 0) return text;
  // The longest first: `a.png` never reads the beginning of `a.png.webp`.
  const any = [...written.keys()]
    .toSorted((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"))
    .join("|");
  return text.replace(
    new RegExp(`(?<![\\w/-])((?:\\.\\.?/)*)(${any})`, "gu"),
    (_, up: string, name: string) => `${up}${written.get(name)!}`,
  );
}

/** A design out of its project; `stayed`: how many of its canvas's pages were the project's app's. */
export interface AloneDesign extends DesignFiles {
  readonly stayed: number;
}

/**
 * The design as it stands without its project: its library's components, look and pictures are its
 * own, its own winning where both have one; what tied it to the project's app (its theme's source,
 * its components' code, the app's pages on the canvas) stays behind.
 */
export function standingAlone(design: DesignFiles, library: DesignFiles | null): AloneDesign {
  const texts = new Map(design.texts);
  const assets = new Map(design.assets);
  if (library !== null) {
    // A picture of the library under a name the design has for another comes under one of its own;
    // one the design took in from it is the same picture.
    const names = new Map<string, string>();
    for (const [file, bytes] of library.assets) {
      const held = assets.get(file);
      if (held?.length === bytes.length && held.every((byte, at) => byte === bytes[at])) continue;
      let name = file;
      for (let n = 2; assets.has(name); n += 1)
        name = file.replace(/(\.[^./]*)?$/u, `-${String(n)}$1`);
      names.set(file, name);
      assets.set(name, bytes);
    }
    for (const [file, text] of Object.entries(handedLibraryFiles(library.texts))) {
      const named = namingFiles(text, names);
      if (file !== THEME_FILE) {
        if (!texts.has(file)) texts.set(file, named);
        continue;
      }
      // As a page draws the two (`composeScreen`): the library's first, never wiped by a reset.
      const own = (texts.get(THEME_FILE) ?? "").replace(NAMESPACE_RESET, "");
      texts.set(THEME_FILE, joinTheme(named, own));
    }
  }
  const text = texts.get(MANIFEST_FILE) ?? null;
  const manifest = readManifest(text);
  const live = manifest.live.filter((page) => page.url !== null);
  texts.set(
    MANIFEST_FILE,
    writeManifest(text, {
      ...manifest,
      live,
      library: null,
      appTheme: null,
      appThemeAt: {},
      links: {},
    }),
  );
  return { texts, assets, stayed: manifest.live.length - live.length };
}

/** The design as its file's bytes. */
export function packDesign(name: string, design: AloneDesign): Uint8Array<ArrayBuffer> {
  const contents = { name, texts: [...design.texts.keys()], stayed: design.stayed };
  const zip: Zippable = { [CONTENTS_FILE]: strToU8(JSON.stringify(contents, null, 2)) };
  for (const [file, text] of design.texts) zip[file] = [strToU8(text), { level: 6 }];
  // Pictures, films and fonts are packed already.
  for (const [file, bytes] of design.assets) zip[file] = [bytes, { level: 0 }];
  return zipSync(zip) as Uint8Array<ArrayBuffer>;
}

/** The design a file holds; throws in words where it holds none. Its Mate judges each file it takes. */
export function unpackDesign(bytes: Uint8Array): AloneDesign & { readonly name: string } {
  let files: ReturnType<typeof unzipSync>;
  let contents: unknown;
  try {
    files = unzipSync(bytes);
    contents = JSON.parse(strFromU8(files[CONTENTS_FILE]!));
  } catch {
    throw new Error(NOT_WHOLE);
  }
  const { name, texts: named, stayed } = (contents ?? {}) as Record<string, unknown>;
  if (typeof name !== "string" || !Array.isArray(named) || files[MANIFEST_FILE] === undefined)
    throw new Error(NOT_WHOLE);
  const isText = new Set<unknown>(named);
  const texts = new Map<string, string>();
  const assets = new Map<string, Uint8Array>();
  for (const [file, held] of Object.entries(files)) {
    if (file === CONTENTS_FILE || file.endsWith("/")) continue;
    if (isText.has(file)) texts.set(file, strFromU8(held));
    else assets.set(file, held);
  }
  return { name, texts, assets, stayed: typeof stayed === "number" ? stayed : 0 };
}
