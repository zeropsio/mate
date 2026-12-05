import * as Equal from "effect/Equal";

/**
 * Compare projection outputs by value so an unchanged output keeps its subscribers quiet.
 * Streamed updates often keep most of their entries and messages by identity. Walk arrays
 * and plain records without hashing so an identical branch ends the walk at once.
 * Effect compares values such as maps, dates and objects that define their own equality.
 */
export function sameValue(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
    return false;
  }
  // Data this deep is no row's: whatever it is, the general rule reads it.
  if (depth > 32) return Equal.equals(a, b);
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let index = 0; index < a.length; index += 1) {
      if (!sameValue(a[index], b[index], depth + 1)) return false;
    }
    return true;
  }
  if (!isPlainRecord(a) || !isPlainRecord(b)) return Equal.equals(a, b);
  const keys = Reflect.ownKeys(a);
  if (keys.length !== Reflect.ownKeys(b).length) return false;
  for (const key of keys) {
    if (!Object.hasOwn(b, key)) return false;
    if (
      !sameValue(
        (a as Record<PropertyKey, unknown>)[key],
        (b as Record<PropertyKey, unknown>)[key],
        depth + 1,
      )
    )
      return false;
  }
  return true;
}

function isPlainRecord(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) && !(Equal.symbol in value);
}
