/** A list painted in arrival order: what stands never moves. */

/**
 * Keys in the order they stood (`placed`), those not placed yet after them in their own order:
 * nothing painted ever moves, a newcomer joins at the end.
 */
export function keepPlaced<T>(
  placed: readonly string[],
  items: readonly T[],
  keyOf: (item: T) => string,
): readonly T[] {
  const byKey = new Map(items.map((item) => [keyOf(item), item] as const));
  const kept = placed.flatMap((key) => {
    const item = byKey.get(key);
    return item === undefined ? [] : [item];
  });
  const standing = new Set(placed);
  return [...kept, ...items.filter((item) => !standing.has(keyOf(item)))];
}
