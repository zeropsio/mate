/**
 * A design at a public link (`hqArtifacts`): the folder `siteFiles` makes, as a link takes it. A
 * link's page loads nothing but the link's own files, at most 200 of them and 20 MiB together, so a
 * font inside a page's style goes as the file it is, once (`siteForLink`). What stays behind is
 * said by `linkBehind`.
 */
import { listWords, oneOrMany } from "../../listWords.ts";

/** HQ's bounds on one link (`mate-hq spec/artifacts.md`). */
export const LINK_FILES_MAX = 200;
export const LINK_BYTES_MAX = 20 * 1024 * 1024;

/** A font's kind, as its file's ending: by its first bytes, else as its data address names it. */
function fontKindOf(bytes: Uint8Array, type: string): string {
  const head = String.fromCharCode(...bytes.subarray(0, 4));
  if (head === "wOF2") return "woff2";
  if (head === "wOFF") return "woff";
  if (head === "OTTO") return "otf";
  if (head === "\u0000\u0001\u0000\u0000" || head === "true") return "ttf";
  return (
    /^(?:font|application)\/(?:x-font-)?([a-z0-9]+)$/iu.exec(type)?.[1]?.toLowerCase() ?? "font"
  );
}

/** How many of a design's screens hold a form: a form sends nothing at a link, as in Play. */
export function screensWithForms(texts: Iterable<string>): number {
  let forms = 0;
  for (const text of texts) if (/<form\b/iu.test(text)) forms += 1;
  return forms;
}

/**
 * What a design's link leaves behind, each as a phrase: what is sure before the press (its live
 * pages, the app's own, and what a form sends), and once its files are made what the export could
 * not pack in (`missing`, its own answer, by name; null before). Whatever the export packs, from
 * the design or from another site, is at the link and is none of them.
 */
export function linkBehind(input: {
  readonly live: number;
  readonly forms: number;
  readonly missing: ReadonlyArray<string> | null;
  /** The screens no slide leads to, which the link leaves out (`siteScreens`); null before. */
  readonly left: number | null;
}): ReadonlyArray<string> {
  const said: string[] = [];
  if (input.left !== null && input.left > 0)
    said.push(
      `${input.left === 1 ? "1 screen" : `${String(input.left)} screens`} that nothing leads to stay out`,
    );
  if (input.live > 0)
    said.push(
      `${oneOrMany(input.live, "the live page stays", "the live pages stay")} out, being the app's own`,
    );
  if (input.forms > 0) said.push("a form sends nothing, as in Play");
  if (input.missing !== null && input.missing.length > 0)
    said.push(
      // Begun with words of its own: a sentence's capital never changes a file's name.
      `the export could not put in ${listWords(input.missing)}, so the link lacks ${oneOrMany(input.missing.length, "it", "them")}`,
    );
  return said;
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
const DATA_URL = /url\(\s*(["']?)data:([^;,)"']*)((?:;[^;,)"']*)*?)(;base64)?,([^)"']*)\1\s*\)/giu;

/**
 * The folder as a link takes it: each font inside a page's style moved to the file it is,
 * `assets/font-N.<kind>`, the same font in every page once; and whether it fits a link (`over`).
 * A font whose data reads as none is left as it stands.
 */
export function siteForLink(site: ReadonlyMap<string, Uint8Array>): {
  readonly files: ReadonlyMap<string, Uint8Array>;
  readonly over: "files" | "size" | null;
} {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const files = new Map(site);
  const fonts = new Map<string, string>();
  for (const [path, bytes] of site) {
    if (!path.endsWith(".html")) continue;
    const text = decoder.decode(bytes);
    const fitted = text.replace(FONT_FACE, (rule) =>
      rule.replace(DATA_URL, (whole, _quote, type, _rest, base64, payload) => {
        let file = fonts.get(whole);
        if (file === undefined) {
          const data = dataBytes(base64 !== undefined, payload as string);
          if (data === null) return whole;
          file = `assets/font-${String(fonts.size + 1)}.${fontKindOf(data, type as string)}`;
          fonts.set(whole, file);
          files.set(file, data);
        }
        return `url("${file}")`;
      }),
    );
    if (fitted !== text) files.set(path, encoder.encode(fitted));
  }
  let size = 0;
  for (const bytes of files.values()) size += bytes.byteLength;
  return {
    files,
    over: files.size > LINK_FILES_MAX ? "files" : size > LINK_BYTES_MAX ? "size" : null,
  };
}

/**
 * How a link's files are made. Raise it by one with a change of the export that people who hold a
 * link should get (a font that did not come along, a way back): every link made before it then
 * offers Update, though its design stands as it did.
 */
const LINK_MADE = 4;

/**
 * The design's state as a link's version says it: its files by their revisions and how its files
 * are made, in one short name, so a link made before a change reads as changed since and offers
 * Update.
 */
export function designLinkVersion(revisions: Iterable<readonly [string, string]>): string {
  const said = [...revisions]
    .map(([file, revision]) => `${file}\u0000${revision}`)
    .toSorted()
    .concat(String(LINK_MADE))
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
