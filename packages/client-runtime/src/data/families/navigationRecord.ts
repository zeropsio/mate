import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

/** Decode each independent fact; an unreadable sibling cannot discard a record. */
export function navigationRecord<F extends Schema.Struct.Fields>(fields: F) {
  const unknownable = <S extends Schema.Constraint>(field: S) =>
    Schema.optionalKey(
      Schema.Union([field, Schema.Undefined]).pipe(
        Schema.catchDecoding(() => Effect.succeedSome(undefined)),
      ),
    );
  const tolerant = Object.fromEntries(
    Object.entries(fields).map(([key, field]) => [key, unknownable(field)]),
  ) as { readonly [K in keyof F]: ReturnType<typeof unknownable<F[K]>> };
  return Schema.Struct(tolerant);
}

/**
 * A list of independent records, each read on its own: one this build cannot read (one HQ kept in
 * an older shape) is left out, never taking the others down, and counted (`unread`), so a reader
 * can say the list is not whole instead of showing what is left as all there is. `undefined` for
 * what is no list.
 */
export const readEach =
  <S extends Schema.Decoder<unknown>>(record: S) =>
  (
    raw: unknown,
  ): { readonly records: ReadonlyArray<S["Type"]>; readonly unread: number } | undefined => {
    const read = Schema.decodeUnknownOption(record);
    if (!Array.isArray(raw)) return undefined;
    const records = raw.flatMap((sent) => Option.toArray(read(sent)));
    return { records, unread: raw.length - records.length };
  };
