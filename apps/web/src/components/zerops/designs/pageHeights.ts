/**
 * What each page of a design last measured of what it holds, kept for as long as the app runs,
 * past the session that measured it: a design opened again lays its rows out from the first
 * frame as they will stay, where a guess at each page's height would move every row under it as
 * the pages measure. A height counts for the page's text and the design's theme it was measured
 * with, and only one measured with every face and picture in is kept (`stills.ts`): a guess never
 * outlives the session that made it. The page measures again anyway and its answer stands.
 * Nothing of it is written anywhere.
 */

interface Measured {
  readonly text: string;
  readonly theme: string | null;
  readonly height: number;
}

/** About as many pages as a few long designs hold; the oldest go first. */
const KEPT = 600;
const measured = new Map<string, Measured>();
const keyOf = (design: string, page: string) => `${design}\u0000${page}`;

/** What the page measured last, whatever its text was then. */
export function lastMeasured(design: string, page: string): number | undefined {
  return measured.get(keyOf(design, page))?.height;
}

/** What the page measured with exactly this text and theme; undefined when it never did. */
export function measuredFor(
  design: string,
  page: string,
  text: string,
  theme: string | null,
): number | undefined {
  const known = measured.get(keyOf(design, page));
  return known !== undefined && known.text === text && known.theme === theme
    ? known.height
    : undefined;
}

export function keepMeasured(
  design: string,
  page: string,
  text: string,
  theme: string | null,
  height: number,
): void {
  const key = keyOf(design, page);
  measured.delete(key);
  measured.set(key, { text, theme, height });
  if (measured.size > KEPT) measured.delete(measured.keys().next().value!);
}
