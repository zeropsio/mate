/**
 * What a derivation builds from one object, built once for as long as that object is held: an index
 * every reader of the same list shares, gone with the list.
 *
 * @module zerops/keptFor
 */
export function keptFor<Source extends object, Value>(
  build: (source: Source) => Value,
): (source: Source) => Value {
  const kept = new WeakMap<Source, { readonly value: Value }>();
  return (source) => {
    const held = kept.get(source);
    if (held !== undefined) return held.value;
    const value = build(source);
    kept.set(source, { value });
    return value;
  };
}
