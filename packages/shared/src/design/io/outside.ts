/**
 * A page made to stand on its own (an export, a folder, a link) brings in what its styles load from
 * other sites: a link blocks every outside address and a folder may be opened offline. A style
 * sheet it imports (`@import`, `<link rel="stylesheet">`) is read and set in its place, and each
 * file a style names (`url(…)`: a font, a picture) comes in as data, where the address can be
 * read. What cannot be read is named; an import or a sheet that cannot is taken away, so the page
 * waits on no address that will not answer.
 */

/** How an outside address is read: its words (a style sheet), or its bytes as data; null when not. */
export interface OutsideReader {
  readonly text: (url: string) => Promise<string | null>;
  readonly data: (url: string) => Promise<string | null>;
}

const IMPORT = /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)([^;]*);/gu;
const URL_IN_CSS = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gu;
const STYLE = /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/giu;
const SHEET_LINK = /<link\b[^>]*\brel\s*=\s*["']?stylesheet["']?[^>]*>/giu;
const ATTRIBUTE_URL = /(\s(?:class|style)=")([^"]*url\([^"]*)(")/giu;

/** An address as a person names it: a font sheet's family, else the file's own name. */
export function outsideName(url: string): string {
  const family = /[?&]family=([^:&]+)/u.exec(url)?.[1];
  if (family) return decodeURIComponent(family.replaceAll("+", " "));
  try {
    return decodeURIComponent(new URL(url).pathname.split("/").at(-1) ?? "") || url;
  } catch {
    return url;
  }
}

const whole = (url: string, base: string | null) => {
  try {
    return base === null ? new URL(url).href : new URL(url, base).href;
  } catch {
    return null;
  }
};

const isOutside = (url: string | null): url is string => url !== null && /^https?:/iu.test(url);

async function replaceAsync(
  text: string,
  pattern: RegExp,
  by: (match: RegExpExecArray) => Promise<string>,
): Promise<string> {
  const parts: Array<string | Promise<string>> = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    parts.push(text.slice(last, match.index), by(match as RegExpExecArray));
    last = match.index + match[0].length;
  }
  parts.push(text.slice(last));
  return (await Promise.all(parts)).join("");
}

/** The page with what its styles load from other sites inside it, and the names of what would not come. */
export async function bringOutsideIn(
  page: string,
  read: OutsideReader,
): Promise<{ readonly page: string; readonly missing: ReadonlyArray<string> }> {
  const missing = new Set<string>();
  // The same address once, however many pages and rules name it.
  const texts = new Map<string, Promise<string | null>>();
  const datas = new Map<string, Promise<string | null>>();
  const textOf = (url: string) => {
    let known = texts.get(url);
    if (known === undefined) texts.set(url, (known = read.text(url)));
    return known;
  };
  const dataOf = (url: string) => {
    let known = datas.get(url);
    if (known === undefined) datas.set(url, (known = read.data(url)));
    return known;
  };

  /** A style's files as data, its imports read in; `base` is where its relative addresses stand. */
  const inline = async (css: string, base: string | null, depth: number): Promise<string> => {
    const imported = await replaceAsync(css, IMPORT, async (match) => {
      const url = whole(match[2] ?? match[4] ?? "", base);
      if (!isOutside(url)) return match[0];
      const text = depth < 3 ? await textOf(url) : null;
      if (text === null) {
        missing.add(outsideName(url));
        return "";
      }
      const inner = await inline(text, url, depth + 1);
      const condition = (match[5] ?? "").trim();
      return condition === "" ? inner : `@media ${condition} {\n${inner}\n}`;
    });
    return replaceAsync(imported, URL_IN_CSS, async (match) => {
      const written = match[2]!;
      if (written.startsWith("data:") || written.startsWith("#")) return match[0];
      const url = whole(written, base);
      if (!isOutside(url)) return match[0];
      const data = await dataOf(url);
      if (data === null) {
        missing.add(outsideName(url));
        return match[0];
      }
      return `url("${data}")`;
    });
  };

  let out = await replaceAsync(page, STYLE, async (match) => {
    const css = await inline(match[2]!, null, 0);
    return `${match[1]}${css}${match[3]}`;
  });
  out = await replaceAsync(out, SHEET_LINK, async (match) => {
    const href = /\bhref\s*=\s*["']?([^"'\s>]+)/iu.exec(match[0])?.[1] ?? "";
    const url = whole(href, null);
    if (!isOutside(url)) return match[0];
    const text = await textOf(url);
    if (text === null) {
      missing.add(outsideName(url));
      return "";
    }
    return `<style>${(await inline(text, url, 1)).replace(/<\/style/giu, "<\\/style")}</style>`;
  });
  // A picture a class or a style names by an outside address (`bg-[url(https://…)]`).
  out = await replaceAsync(out, ATTRIBUTE_URL, async (match) => {
    const inner = await replaceAsync(match[2]!, URL_IN_CSS, async (found) => {
      // A class writes an address's underscores as `\_` (Tailwind reads `_` as a space).
      const url = whole(found[2]!.replace(/\\(.)/gu, "$1"), null);
      if (!isOutside(url)) return found[0];
      const data = await dataOf(url);
      if (data === null) {
        missing.add(outsideName(url));
        return found[0];
      }
      return `url(${data})`;
    });
    return `${match[1]}${inner}${match[3]}`;
  });
  return { page: out, missing: [...missing] };
}
