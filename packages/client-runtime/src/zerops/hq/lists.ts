/**
 * The one reader of a list HQ sends: entry by entry, so one this build cannot read never hides the
 * others. The clients' answers and the store's facts read their lists through it.
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

const told = new Set<string>();

/** Logs once what this build could not read in a list HQ sent: an entry, or a section of one. */
export function tellUnread(list: string, id: string): void {
  const name = `${list}/${id}`;
  if (told.has(name)) return;
  told.add(name);
  Effect.runSync(
    Effect.logWarning("HQ sent an entry of a list this build cannot read", { list, id }),
  );
}

const NAMING = ["projectId", "key", "id", "number", "tag", "name"];
/** What HQ calls an entry this build cannot read: its first own name, else its place in the list. */
export function sentName(sent: unknown, index: number): string {
  if (typeof sent === "object" && sent !== null)
    for (const member of NAMING) {
      const name: unknown = Reflect.get(sent, member);
      if ((typeof name === "string" && name !== "") || typeof name === "number")
        return String(name);
    }
  return String(index);
}

/** A list read one entry at a time: the entries read, and the names of those left out. */
export interface EntriesRead<A> {
  readonly entries: ReadonlyArray<A>;
  readonly unread: ReadonlyArray<string>;
}

/**
 * Reads a list of `entry` one entry at a time. One this build cannot read is left out, never taking
 * the others down, and logged under `list`. A list that a release, a deletion or a revoke is decided
 * from stays a `Schema.Array`, whole or refused.
 */
export function entriesOf<S extends Schema.Decoder<unknown>>(list: string, entry: S) {
  const read = Schema.decodeUnknownOption(entry);
  return (raw: ReadonlyArray<unknown>): EntriesRead<S["Type"]> => {
    const entries: Array<S["Type"]> = [];
    const unread: Array<string> = [];
    raw.forEach((sent, index) => {
      const value = read(sent);
      if (Option.isSome(value)) entries.push(value.value);
      else unread.push(sentName(sent, index));
    });
    for (const name of unread) tellUnread(list, name);
    return { entries, unread };
  };
}

/** `entriesOf` as a schema, for a list whose readers need no word of what was left out. */
export function eachOf<S extends Schema.Decoder<unknown>>(list: string, entry: S) {
  const read = entriesOf(list, entry);
  return Schema.Array(Schema.Unknown).pipe(
    Schema.decodeTo(
      Schema.Array(Schema.toType(entry)),
      SchemaTransformation.transform({
        decode: (raw: ReadonlyArray<unknown>) => read(raw).entries,
        encode: (entries: ReadonlyArray<S["Type"]>): ReadonlyArray<unknown> => entries,
      }),
    ),
  );
}
