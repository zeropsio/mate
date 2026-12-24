/**
 * Steps as ops on element ids (`ops.ts`) as JSON reads them back: a Mate's record of a design on
 * its disk, and the `ops` beside a file in a live change between Mates. One schema for both, so
 * what one side writes the other reads as the same op.
 */
import * as Schema from "effect/Schema";

import type { WordRun } from "./model.ts";
import type { Op, OpStep } from "./ops.ts";

const WordRunSchema: Schema.Codec<WordRun> = Schema.Union([
  Schema.String,
  Schema.Struct({ break: Schema.Literal(true) }),
  Schema.Struct({
    node: Schema.String,
    runs: Schema.Array(Schema.suspend(() => WordRunSchema)),
    kept: Schema.optionalKey(Schema.Literal(true)),
  }),
]);

const Place = { parent: Schema.String, after: Schema.NullOr(Schema.String) };
const Piece = {
  id: Schema.String,
  was: Schema.String,
  ids: Schema.Array(Schema.String),
  ...Place,
};
const Head = Schema.Struct({
  title: Schema.optionalKey(Schema.String),
  width: Schema.optionalKey(Schema.Number),
  height: Schema.optionalKey(Schema.NullOr(Schema.Number)),
});

export const OpSchema: Schema.Codec<Op> = Schema.Union([
  Schema.Struct({
    op: Schema.Literal("style"),
    id: Schema.String,
    prop: Schema.String,
    to: Schema.NullOr(Schema.String),
    from: Schema.NullOr(Schema.String),
    when: Schema.optionalKey(Schema.Struct({ prop: Schema.String, value: Schema.String })),
  }),
  Schema.Struct({
    op: Schema.Literal("class"),
    id: Schema.String,
    name: Schema.String,
    to: Schema.Boolean,
    from: Schema.Boolean,
  }),
  Schema.Struct({
    op: Schema.Literal("attr"),
    id: Schema.String,
    name: Schema.String,
    to: Schema.NullOr(Schema.String),
    from: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({
    op: Schema.Literal("text"),
    id: Schema.String,
    to: Schema.String,
    from: Schema.String,
  }),
  Schema.Struct({
    op: Schema.Literal("runs"),
    id: Schema.String,
    to: Schema.Array(WordRunSchema),
    from: Schema.Array(WordRunSchema),
  }),
  Schema.Struct({ op: Schema.Literal("insert"), id: Schema.String, html: Schema.String, ...Place }),
  Schema.Struct({ op: Schema.Literal("delete"), ...Piece }),
  Schema.Struct({ op: Schema.Literal("restore"), ...Piece }),
  Schema.Struct({
    op: Schema.Literal("move"),
    id: Schema.String,
    from: Schema.Struct(Place),
    ...Place,
  }),
  Schema.Struct({ op: Schema.Literal("head"), to: Head, from: Head }),
  Schema.Struct({
    op: Schema.Literal("token"),
    id: Schema.String,
    to: Schema.NullOr(Schema.String),
    from: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({
    op: Schema.Literal("entry"),
    id: Schema.String,
    to: Schema.Unknown,
    from: Schema.Unknown,
  }),
  Schema.Struct({ op: Schema.Literal("make"), file: Schema.String, text: Schema.String }),
  Schema.Struct({ op: Schema.Literal("drop"), file: Schema.String, was: Schema.String }),
  Schema.Struct({ op: Schema.Literal("rename"), file: Schema.String, to: Schema.String }),
  Schema.Struct({
    op: Schema.Literal("undo"),
    of: Schema.Struct({ seat: Schema.String, clock: Schema.Number }),
  }),
  Schema.Struct({
    op: Schema.Literal("whole"),
    file: Schema.String,
    to: Schema.NullOr(Schema.String),
    from: Schema.NullOr(Schema.String),
  }),
]);

export const OpStepSchema: Schema.Codec<OpStep> = Schema.Struct({
  seat: Schema.String,
  clock: Schema.Number,
  file: Schema.String,
  ops: Schema.Array(OpSchema),
});
