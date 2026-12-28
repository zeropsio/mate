import { useState } from "react";

/**
 * The order the way in lists a Mate's designs: the one changed last first, as the project's page
 * shows its newest (HQ's `designs:<appId>`): by `changedAt`, one with none after the rest, a tie by
 * the folder's name in byte order. A design just made and not saved yet is changed now (its
 * newest file's time), so it stands first.
 */
export function designsChangedLastFirst<T extends { readonly changedAt: string | null }>(
  designs: ReadonlyArray<T & { readonly path: string }>,
): ReadonlyArray<T & { readonly path: string }> {
  const time = (at: string | null) => {
    const ms = at === null ? Number.NaN : Date.parse(at);
    return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
  };
  const folder = (path: string) => path.slice(path.lastIndexOf("/") + 1);
  return designs.toSorted((a, b) => {
    const by = time(b.changedAt) - time(a.changedAt);
    if (by !== 0 && !Number.isNaN(by)) return by;
    const x = folder(a.path);
    const y = folder(b.path);
    return x < y ? -1 : x > y ? 1 : 0;
  });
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
