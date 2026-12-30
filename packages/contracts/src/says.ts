/**
 * What an owner says of where a thing stands, as a finished answer: a window draws `label`, `line`, `tone`
 * and `moving` as they come. Only the owner of a concept compares its `word` (`nextOnItsMate`).
 *
 * @module says
 */
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

const SaysTone = Schema.Literals(["neutral", "info", "success", "warning", "danger"]);
type SaysTone = typeof SaysTone.Type;

const isSaysTone = Schema.is(SaysTone);

export const Says = Schema.Struct({
  /** The owner's name of the state, for a log or a test. The owner may add one at any time. */
  word: Schema.String,
  /** The state in a word or two: "Not begun". */
  label: Schema.String,
  /** The sentence that says why, and what a person can do: "Work could not begin.". */
  line: Schema.String,
  /** A tone this version does not know reads as neutral. */
  tone: Schema.String.pipe(
    Schema.decodeTo(
      SaysTone,
      SchemaTransformation.transform<SaysTone, string>({
        decode: (tone) => (isSaysTone(tone) ? tone : "neutral"),
        encode: (tone) => tone,
      }),
    ),
  ),
  /** Whether it goes on by itself; `false`: it waits for a person. */
  moving: Schema.Boolean,
  /** When it began to stand so, and when the owner last saw it; `null`: not known. */
  since: Schema.NullOr(Schema.String),
  seen: Schema.NullOr(Schema.String),
});
export type Says = typeof Says.Type;

export const May = Schema.Struct({
  act: Schema.String,
  basis: Schema.optionalKey(Schema.String),
  not: Schema.optionalKey(Schema.String),
  line: Schema.optionalKey(Schema.String),
});
export type May = typeof May.Type;
