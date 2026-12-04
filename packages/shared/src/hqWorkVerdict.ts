import * as Schema from "effect/Schema";

export const HqWorkState = Schema.Literals([
  "notStarted",
  "making",
  "checked",
  "merged",
  "live",
  "ended",
]);
export type HqWorkState = typeof HqWorkState.Type;

export const HqWorkAskKind = Schema.Literals([
  "fix",
  "retry",
  "answer",
  "broken-need",
  "accept",
  "accept-merge",
  "merge",
  "ask-mate",
  "review",
  "try-again",
  "rebuild",
  "reconnect",
]);
export const HqWorkAsk = Schema.Struct({ kind: HqWorkAskKind, since: Schema.String });
export type HqWorkAsk = typeof HqWorkAsk.Type;

export const HqWorkStands = Schema.Struct({
  stage: Schema.Boolean,
  release: Schema.NullOr(Schema.Literals(["carried", "pending", "not-carried"])),
  reason: Schema.NullOr(
    Schema.Literals([
      "outside-candidate",
      "not-production",
      "no-candidate",
      "outside-production",
      "history-unknown",
    ]),
  ),
  liveIn: Schema.NullOr(Schema.String),
});

export const HqWorkVerdict = Schema.Struct({
  key: Schema.String,
  state: Schema.Union([HqWorkState, Schema.Literal("unknown")]),
  stands: Schema.NullOr(HqWorkStands),
  ask: Schema.optionalKey(Schema.NullOr(HqWorkAsk)),
  mine: Schema.optionalKey(Schema.Boolean),
});
export type HqWorkVerdict = typeof HqWorkVerdict.Type;
