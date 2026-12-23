/**
 * The order the way in lists a Mate's designs: by whichever came last of this person having it
 * open and its newest change, so the design just left and the one somebody just made both stand
 * first. Never the alphabet.
 */
export function designsLastOpenedFirst<T extends { readonly changedAt: string | null }>(
  designs: ReadonlyArray<T & { readonly path: string }>,
  openedAt: (path: string) => string | undefined,
): ReadonlyArray<T & { readonly path: string }> {
  const time = (at: string | null | undefined) => {
    const ms = at == null ? Number.NaN : Date.parse(at);
    return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
  };
  const last = (design: { readonly path: string; readonly changedAt: string | null }) =>
    Math.max(time(openedAt(design.path)), time(design.changedAt));
  return designs.toSorted((a, b) => last(b) - last(a));
}
