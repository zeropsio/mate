// @effect-diagnostics nodeBuiltinImport:off -- the native hash: a write names the same text many times.
/**
 * Which files of a design folder the Mate reads, writes and serves, and the names it may give them.
 * Pure: the service (`Designs.ts`) reads the disk and asks these.
 */
import * as NodeCrypto from "node:crypto";

import { DESIGNS_FOLDER } from "@t3tools/shared/design/format";

/** Where an agent inside the container reads the guide, the styles and a design's pages. */
export const DESIGN_ROUTE_PREFIX = "/api/mate/design/";

/**
 * Files a person or an agent edits as text; any other file is a picture, a font or ignored. An SVG
 * is a picture: a screen loads it by its address, and a drawing edited on the canvas stands in the
 * screen's own HTML.
 */
const TEXT_EXTENSIONS = new Set([".html", ".css", ".json", ".js", ".md", ".txt", ".glsl"]);

/** How deep a design's own folders go (`parts/`, `assets/fonts/`); deeper is never read. */
export const DESIGN_FOLDER_DEPTH = 3;
/** The most files one design is read with; the rest wait for the person to tidy it. */
const DESIGN_FILE_COUNT = 400;

const extensionOf = (file: string): string => {
  const base = file.slice(file.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  return dot <= 0 ? "" : base.slice(dot).toLowerCase();
};

/** A segment a design may hold: no hidden file, no `.`/`..`, no separator or control character. */
const isPlainSegment = (segment: string): boolean =>
  segment.length > 0 &&
  segment.length <= 128 &&
  !segment.startsWith(".") &&
  // oxlint-disable-next-line no-control-regex
  !/[\\/\u0000-\u001f\u007f]/u.test(segment);

/** A file's name inside its design, `parts/button.html`: relative, plain segments, not too deep. */
export const isDesignFileName = (file: string): boolean => {
  const segments = file.split("/");
  return segments.length <= DESIGN_FOLDER_DEPTH + 1 && segments.every(isPlainSegment);
};

/** A text file of a design: the canvas edits it and the stream carries its text. */
export const isDesignTextFile = (file: string): boolean => TEXT_EXTENSIONS.has(extensionOf(file));

/** A picture, video or font the page loads by its signed address. */
export const isDesignAssetFile = (file: string): boolean => ASSET_EXTENSIONS.has(extensionOf(file));

/**
 * A file of a photo's folder (`assets/<name>.photo/`, its editor's): a tile named by a digest of
 * what it holds (a PNG: a layer's pixels kept as they are, their alpha straight), or the flat
 * picture of a state Done wrote, named as the photo and numbered (`egret-3.webp`, a WebP); null
 * for any other name.
 */
export const photoFileKind = (file: string): "tile" | "flat" | null => {
  const named =
    /^assets\/(?:[^/]+\/)?([^/]+)\.photo\/(?:(t-[0-9a-f]{16,64})\.png|\1-[1-9][0-9]{0,8}\.webp)$/u.exec(
      file,
    );
  return named === null || !isDesignFileName(file)
    ? null
    : named[2] === undefined
      ? "flat"
      : "tile";
};

/**
 * Counts a design's files as a reader meets them in its walk, and says whether this one is read.
 * Only a text, picture, film or font counts: files of a kind Designs ignore (an icon set in another
 * format) never push the design's own pages past `DESIGN_FILE_COUNT`. Nor do a photo's tiles:
 * one photo holds dozens, and only its editor reads them.
 */
export const designFileCount = (): ((file: string) => boolean) => {
  let count = 0;
  return (file) =>
    (isDesignTextFile(file) || isDesignAssetFile(file)) &&
    (photoFileKind(file) === "tile" || ++count <= DESIGN_FILE_COUNT);
};

/**
 * The working copy and design name a design's path names, `app/design/checkout` → `app`,
 * `checkout`; `design/checkout` is the server's own copy (`""`). Null for any other shape.
 */
export const parseDesignPath = (
  path: string,
): { readonly copy: string; readonly name: string } | null => {
  const segments = path.split("/");
  if (segments.length < 2 || !segments.every(isPlainSegment)) return null;
  const name = segments.at(-1)!;
  if (segments.at(-2) !== DESIGNS_FOLDER) return null;
  return { copy: segments.slice(0, -2).join("/"), name };
};

/** The name git gives a file of exactly these bytes. */
export const contentId = (bytes: Uint8Array): string =>
  NodeCrypto.createHash("sha1")
    .update(`blob ${String(bytes.length)}\0`)
    .update(bytes)
    .digest("hex");

/** Names exactly these bytes. */
export const revisionOf = (bytes: Uint8Array): string =>
  NodeCrypto.createHash("sha256").update(bytes).digest("hex").slice(0, 24);

/**
 * A picture's or font's revision: its size and change time. It is never read whole to stream its
 * address, so its revision changes only when the disk says the file did.
 */
export const assetRevisionOf = (size: number, mtimeMs: number): string =>
  `${size.toString(36)}-${Math.trunc(mtimeMs).toString(36)}`;

/** What a picture or font is, by its first bytes, never by the name it came with. */
const ASSET_SIGNATURES: ReadonlyArray<{
  readonly extension: string;
  readonly matches: (bytes: Uint8Array) => boolean;
}> = [
  { extension: ".png", matches: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]) },
  { extension: ".jpg", matches: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  { extension: ".gif", matches: (b) => ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a") },
  { extension: ".webp", matches: (b) => ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP") },
  {
    extension: ".avif",
    matches: (b) => ascii(b, 4, "ftyp") && (ascii(b, 8, "avif") || ascii(b, 8, "avis")),
  },
  // A film: an ISO file of another brand than a picture's (`isom`, `mp42`, `qt  `), or WebM.
  { extension: ".mov", matches: (b) => ascii(b, 4, "ftyp") && ascii(b, 8, "qt  ") },
  { extension: ".mp4", matches: (b) => ascii(b, 4, "ftyp") && !ascii(b, 8, "heic") },
  {
    extension: ".webm",
    matches: (b) =>
      startsWith(b, [0x1a, 0x45, 0xdf, 0xa3]) &&
      new TextDecoder().decode(b.subarray(0, 64)).includes("webm"),
  },
  { extension: ".woff2", matches: (b) => ascii(b, 0, "wOF2") },
  { extension: ".woff", matches: (b) => ascii(b, 0, "wOFF") },
  { extension: ".otf", matches: (b) => ascii(b, 0, "OTTO") },
  {
    extension: ".ttf",
    matches: (b) => startsWith(b, [0x00, 0x01, 0x00, 0x00]) || ascii(b, 0, "true"),
  },
  { extension: ".svg", matches: isSvg },
];

const ASSET_EXTENSIONS = new Set([
  ...ASSET_SIGNATURES.map((signature) => signature.extension),
  ".jpeg",
]);

function startsWith(bytes: Uint8Array, prefix: ReadonlyArray<number>): boolean {
  return prefix.every((byte, index) => bytes[index] === byte);
}

function ascii(bytes: Uint8Array, offset: number, text: string): boolean {
  for (let index = 0; index < text.length; index++) {
    if (bytes[offset + index] !== text.charCodeAt(index)) return false;
  }
  return true;
}

/** An XML text whose root is `<svg>`: only its prolog, comments and doctype may stand before it. */
function isSvg(bytes: Uint8Array): boolean {
  const start = new TextDecoder().decode(bytes.subarray(0, 4096));
  return /^\uFEFF?(?:\s|<\?xml[^>]*>|<!--[\s\S]*?-->|<!DOCTYPE\s+svg[^>[]*>)*<svg[\s>]/iu.test(
    start,
  );
}

/** The extension the bytes are, or null for anything that is no picture, film or font we serve. */
export const sniffAsset = (bytes: Uint8Array): string | null =>
  ASSET_SIGNATURES.find((signature) => signature.matches(bytes))?.extension ?? null;

/**
 * A safe, free name under `assets/` for a picture put in: the name it came with in lower case,
 * plain letters, digits and dashes, shortened, then the putting Mate's `tail` (null for none), the
 * extension its bytes say, and `-2`, `-3`… when taken. The tail comes after the shortening, so two
 * Mates putting in one long name at once never write one file.
 */
export const freeAssetName = (
  name: string,
  extension: string,
  taken: (file: string) => boolean,
  tail: string | null,
): string => {
  const dot = name.lastIndexOf(".");
  const clean =
    (dot > 0 ? name.slice(0, dot) : name)
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, 60) || "picture";
  const stem = tail === null ? clean : `${clean}-${tail}`;
  for (let index = 1; ; index++) {
    const file = `assets/${index === 1 ? stem : `${stem}-${index}`}${extension}`;
    if (!taken(file)) return file;
  }
};

/**
 * A free name for a file copied in from another design: its own name while that is free, else
 * `-2`, `-3`… before its extension, in its own folder (`parts/button-2.html`).
 */
export const freeCopyName = (file: string, taken: (file: string) => boolean): string => {
  if (!taken(file)) return file;
  const slash = file.lastIndexOf("/");
  const dot = file.lastIndexOf(".");
  const cut = dot > slash + 1 ? dot : file.length;
  for (let index = 2; ; index++) {
    const candidate = `${file.slice(0, cut)}-${index}${file.slice(cut)}`;
    if (!taken(candidate)) return candidate;
  }
};

/**
 * Where a page loads a file of its design from: under the folder's signed address, with its
 * revision, so a file written anew under its name is another address and every viewer asks for it
 * again, past whatever a browser kept of the one before. The route reads the path alone. Each
 * segment of the name is encoded, the slashes kept (`assets/hero%20image.png`).
 */
export const fileAddress = (prefix: string, file: string, revision: string): string =>
  `${prefix}${file.split("/").map(encodeURIComponent).join("/")}?v=${encodeURIComponent(revision)}`;
