import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaAST from "effect/SchemaAST";

import { sentName, tellUnread } from "../../zerops/hq/lists.ts";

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
 * A list of independent records, each read at the size of its facts. A record whose key or core
 * state (its required members) this build cannot read is left out, never taking the others down.
 * Each optional member is an independent section and reads on its own: one this build cannot read
 * (one HQ sends in a newer or older shape) is left out of its record, which stays, and is named in
 * `unreadParts` as `<record>.<member>`, so it reads unknown, never as a section HQ did not send.
 * `unread` counts the records not read whole, left out or missing a section, and `unreadNames`
 * names them, so a reader can say the list is not whole instead of showing what is left as all
 * there is. A record left out is logged under `list` (`tellUnread`). `finish` runs on each record
 * read (a struct's own transformation), `nameOf` names it in `unreadParts` (its place in the list
 * by default). `undefined` for what is no list.
 */
export const readEach =
  <F extends Schema.Struct.Fields, A = Schema.Struct.Type<F>>(
    fields: F,
    options: {
      readonly list: string;
      readonly finish?: (record: Schema.Struct.Type<F>) => A;
      readonly nameOf?: (record: A, index: number) => string;
    },
  ) =>
  (
    raw: unknown,
  ):
    | {
        readonly records: ReadonlyArray<A>;
        readonly unread: number;
        readonly unreadNames: ReadonlyArray<string>;
        readonly unreadParts: ReadonlyArray<string>;
      }
    | undefined => {
    if (!Array.isArray(raw)) return undefined;
    const read = sectionReader(fields);
    const records: Array<A> = [];
    const unreadNames: Array<string> = [];
    const unreadParts: Array<string> = [];
    let unread = 0;
    raw.forEach((sent: unknown, index) => {
      const record = read(sent);
      const partial = record !== null && record.unread.length > 0;
      if (record === null || partial) unread += 1;
      if (record === null) {
        const left = sentName(sent, index);
        unreadNames.push(left);
        tellUnread(options.list, left);
        return;
      }
      const value = options.finish ? options.finish(record.value) : (record.value as unknown as A);
      records.push(value);
      if (!partial) return;
      const name = options.nameOf ? options.nameOf(value, index) : String(index);
      unreadNames.push(name);
      for (const member of record.unread) unreadParts.push(`${name}.${member}`);
    });
    return { records, unread, unreadNames, unreadParts };
  };

/**
 * A list `readEach` read, folded into the one held for it: each section it named in
 * `unreadParts` keeps the value the held record of the same name carries, the last one read, and
 * stays absent where none was. The rest is the list as read.
 */
export function keepUnreadParts<T extends object>(
  held: ReadonlyArray<T> | undefined,
  records: ReadonlyArray<T>,
  unreadParts: ReadonlyArray<string> | undefined,
  nameOf: (record: T) => string,
): ReadonlyArray<T> {
  if (held === undefined || unreadParts === undefined || unreadParts.length === 0) return records;
  const heldByName = new Map(held.map((record) => [nameOf(record), record]));
  return records.map((record) => {
    const name = nameOf(record);
    const before = heldByName.get(name);
    if (before === undefined) return record;
    const kept: Record<string, unknown> = { ...(record as Record<string, unknown>) };
    for (const part of unreadParts) {
      if (!part.startsWith(`${name}.`)) continue;
      const member = part.slice(name.length + 1);
      if (Object.hasOwn(before, member)) kept[member] = Reflect.get(before, member);
    }
    return kept as T;
  });
}

/**
 * Reads one record of `fields`: its required members all at once (`null` when they cannot be
 * read), then each optional member it carries on its own, leaving out and naming in `unread` each
 * one this build cannot read.
 */
function sectionReader<F extends Schema.Struct.Fields>(fields: F) {
  const decoderOf = (members: Schema.Struct.Fields) =>
    Schema.decodeUnknownOption(Schema.Struct(members) as unknown as Schema.Codec<object>);
  const required: Record<string, Schema.Struct.Fields[string]> = {};
  const optional: Array<[string, (raw: unknown) => Option.Option<object>]> = [];
  for (const [member, field] of Object.entries(fields)) {
    if (!SchemaAST.isOptional(field.ast)) required[member] = field;
    else {
      const one = decoderOf({ [member]: field });
      optional.push([member, (raw) => one({ [member]: raw })]);
    }
  }
  const core = decoderOf(required);
  return (
    raw: unknown,
  ): { readonly value: Schema.Struct.Type<F>; readonly unread: ReadonlyArray<string> } | null => {
    const read = Option.getOrNull(core(raw));
    if (read === null || typeof raw !== "object" || raw === null) return null;
    const value: Record<string, unknown> = { ...read };
    const unread: Array<string> = [];
    for (const [member, decode] of optional) {
      if (!Object.hasOwn(raw, member)) continue;
      const section = decode(Reflect.get(raw, member));
      if (Option.isSome(section)) value[member] = Reflect.get(section.value, member);
      else unread.push(member);
    }
    return { value: value as Schema.Struct.Type<F>, unread };
  };
}
