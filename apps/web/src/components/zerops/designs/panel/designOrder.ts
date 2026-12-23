import { useState } from "react";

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

/**
 * The list as it stands while it is in view: in the order it was first shown, whatever others
 * draw meanwhile, so the row under the pointer stays the one it was. A design new to it (made
 * meanwhile) stands first; one gone leaves its place.
 */
export function standingOrder<T extends { readonly path: string }>(
  shown: ReadonlyArray<string>,
  designs: ReadonlyArray<T>,
): ReadonlyArray<T> {
  const rank = new Map(shown.map((path, index) => [path, index]));
  const known = designs.filter((design) => rank.has(design.path));
  return [
    ...designs.filter((design) => !rank.has(design.path)),
    ...known.toSorted((a, b) => rank.get(a.path)! - rank.get(b.path)!),
  ];
}

/** `standingOrder` for as long as the component that lists them stays. */
export function useStandingOrder<T extends { readonly path: string }>(
  designs: ReadonlyArray<T>,
): ReadonlyArray<T> {
  const [shown, setShown] = useState<ReadonlyArray<string>>(() =>
    designs.map((design) => design.path),
  );
  const ordered = standingOrder(shown, designs);
  const paths = ordered.map((design) => design.path);
  if (paths.length !== shown.length || paths.some((path, index) => path !== shown[index])) {
    setShown(paths);
  }
  return ordered;
}
