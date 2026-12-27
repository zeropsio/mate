/**
 * The style sheets a worker frame's page imports, as the app reads them for it once
 * (`pageBytes`): their addresses made absolute, the faces the page's letters use, and those faces'
 * files written in as bytes. Which pictures and sheets a page names is compose's to say, by the
 * places it loads them from (`ComposeInput.bytes`); this is only what a sheet's text needs.
 */
import type { ComposedScreen } from "@t3tools/shared/design/compose";

const WEB = /^https?:\/\//iu;
const URL_IN_CSS = /url\(\s*(['"]?)([^'")]+?)\1\s*\)/giu;

/**
 * A sheet's text with every address it names made absolute against where it was answered from
 * (`base`, after redirects), so it holds wherever it is written; null where it imports another
 * sheet, which is left to the frame with it.
 */
export function sheetResolved(css: string, base: string): string | null {
  if (/@import\b/iu.test(css)) return null;
  return css.replace(URL_IN_CSS, (whole, quote: string, address: string) => {
    const trimmed = address.trim();
    if (/^(?:data|blob):/iu.test(trimmed)) return whole;
    try {
      return `url(${quote}${new URL(trimmed, base).href}${quote})`;
    } catch {
      return whole;
    }
  });
}

/** The ranges a face's `unicode-range` names; empty for a face that names none (every letter). */
const rangesOf = (face: string): ReadonlyArray<readonly [number, number]> => {
  const range = /unicode-range\s*:\s*([^;}]+)/iu.exec(face)?.[1];
  if (range === undefined) return [];
  return range.split(",").flatMap((part) => {
    const found = /u\+([0-9a-f?]+)(?:-([0-9a-f]+))?/iu.exec(part.trim());
    if (!found) return [];
    const from = Number.parseInt(found[1]!.replaceAll("?", "0"), 16);
    const to = found[2]
      ? Number.parseInt(found[2], 16)
      : Number.parseInt(found[1]!.replaceAll("?", "f"), 16);
    return Number.isFinite(from) && Number.isFinite(to) ? [[from, to] as const] : [];
  });
};

/** The files of a sheet's faces the page's letters use: the frame never asks for the others. */
export function facesUsed(css: string, letters: ReadonlySet<number>): ReadonlyArray<string> {
  const files = new Set<string>();
  for (const found of css.matchAll(/@font-face\s*\{[^}]*\}/giu)) {
    const ranges = rangesOf(found[0]);
    const used =
      ranges.length === 0 ||
      [...letters].some((letter) => ranges.some(([from, to]) => letter >= from && letter <= to));
    if (!used) continue;
    for (const file of found[0].matchAll(URL_IN_CSS))
      if (WEB.test(file[2]!.trim())) files.add(file[2]!.trim());
  }
  return [...files];
}

/** A sheet with the faces' files read written in as bytes; the others stay the frame's to read. */
export function facesWith(css: string, files: ReadonlyMap<string, string>): string {
  return css.replace(/@font-face\s*\{[^}]*\}/giu, (face) =>
    face.replace(URL_IN_CSS, (whole, _quote: string, address: string) => {
      const data = files.get(address.trim());
      return data === undefined ? whole : `url("${data}")`;
    }),
  );
}

/** The page's own letters, which its faces are chosen by. */
export function lettersOf(composed: ComposedScreen): ReadonlySet<number> {
  const letters = new Set<number>();
  for (const letter of composed.live.body.replace(/<[^>]*>/gu, " "))
    letters.add(letter.codePointAt(0)!);
  return letters;
}
