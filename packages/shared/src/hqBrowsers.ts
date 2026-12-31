import * as Schema from "effect/Schema";

export const HqBrowser = Schema.Struct({
  id: Schema.String,
  name: Schema.optionalKey(Schema.String),
  known: Schema.Boolean,
  firstUsedAt: Schema.String,
  lastUsedAt: Schema.String,
  signedOutAt: Schema.optionalKey(Schema.String),
  code: Schema.optionalKey(Schema.String),
  key: Schema.optionalKey(Schema.String),
  number: Schema.optionalKey(Schema.String),
});
export type HqBrowser = typeof HqBrowser.Type;

export const HqBrowsers = Schema.Struct({
  this: Schema.optionalKey(Schema.String),
  known: Schema.Boolean,
  browsers: Schema.Array(HqBrowser),
});
export type HqBrowsers = typeof HqBrowsers.Type;
