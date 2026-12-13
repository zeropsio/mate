/**
 * The one reader of an open field: a closed list's value from another system whose owning spec
 * marks the field open (docs/seam-rules.md, "An open value is the spec's word"). A value this
 * client knows decodes to itself; any other word decodes to `{ unknown: word }`, keeping the word,
 * and never fails the record that carries it.
 */
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

/** A word an open field carried that this client does not know. */
export interface UnknownWord {
  readonly unknown: string;
}

const UnknownWordSchema = Schema.Struct({ unknown: Schema.String });

const fromUnknownWord = Schema.String.pipe(
  Schema.decodeTo(
    UnknownWordSchema,
    SchemaTransformation.transform<UnknownWord, string>({
      decode: (word) => ({ unknown: word }),
      encode: (value) => value.unknown,
    }),
  ),
);

/** An open field over `literals`: each known value as itself, any other word as unknown. */
export const openLiterals = <const L extends ReadonlyArray<string>>(literals: L) =>
  Schema.Union([Schema.Literals(literals), fromUnknownWord]);
