/**
 * The order the way in lists a Mate's designs: the one this person had open last first, then the
 * rest by their newest change. Never the alphabet: the design just left is the one looked for.
 */
export function designsLastOpenedFirst<T extends { readonly changedAt: string | null }>(
  designs: ReadonlyArray<T & { readonly path: string }>,
  openedAt: (path: string) => string | undefined,
): ReadonlyArray<T & { readonly path: string }> {
  const time = (at: string | null | undefined) => {
    const ms = at == null ? Number.NaN : Date.parse(at);
    return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
  };
  return designs.toSorted(
    (a, b) =>
      time(openedAt(b.path)) - time(openedAt(a.path)) || time(b.changedAt) - time(a.changedAt),
  );
}
