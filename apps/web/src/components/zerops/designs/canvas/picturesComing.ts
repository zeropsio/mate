/**
 * The pictures and fonts a page's new text names that the design does not hold yet, as another's
 * step brings it (their file comes only with that Mate's save): each is coming, and one that took
 * the place of a picture the page drew a moment ago stands in by that one until it comes, never an
 * empty box. Pure.
 */

/** A design's own file a page names: `assets/…`, as written (`./` let go). */
const REFERENCE =
  /\b(?:src|href|poster)=["']([^"']+)["']|\bsrcset=["']([^"']+)["']|url\(\s*['"]?([^'")\s]+)['"]?\s*\)/gu;

/** The design's files a text names, in the order it names them. */
export function assetsNamed(text: string): ReadonlyArray<string> {
  const named: Array<string> = [];
  for (const match of text.matchAll(REFERENCE)) {
    const found =
      match[2] === undefined
        ? [match[1] ?? match[3]!]
        : match[2].split(",").map((one) => one.trim().split(/\s+/u)[0]!);
    for (const one of found) {
      const file = one.replace(/^\.\//u, "");
      if (file.startsWith("assets/")) named.push(file);
    }
  }
  return named;
}

/**
 * What a page's change from `before` to `after` brings that `held` does not hold: the files coming,
 * and for each that took the place of one drawn, at the same place among the page's pictures, what
 * that one was drawn as (`drawnAs`: itself where held, else what stood in for it), to draw meanwhile:
 * a picture replaced twice before the first came carries on as the one drawn.
 */
export function picturesComing(
  before: string | null,
  after: string,
  held: (file: string) => boolean,
  drawnAs: (file: string) => string | null = (file) => (held(file) ? file : null),
): { readonly coming: ReadonlyArray<string>; readonly standIns: ReadonlyMap<string, string> } {
  const was = before === null ? [] : assetsNamed(before);
  const now = assetsNamed(after);
  const coming = [...new Set(now.filter((file) => !held(file) && !was.includes(file)))];
  const standIns = new Map<string, string>();
  if (was.length === now.length)
    for (const [at, file] of now.entries()) {
      const old = was[at]!;
      const drawn = old === file || !coming.includes(file) ? null : drawnAs(old);
      if (drawn !== null) standIns.set(file, drawn);
    }
  return { coming, standIns };
}
