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

/** A standing named by its Work key: for Live work, the landed release whose membership brought it. */
export const HqWorkKeyStands = Schema.Struct({
  ...HqWorkStands.fields,
  since: Schema.NullOr(Schema.String),
});

/** HQ's verdict on one Work key, on the change's or task's own record: its title and standing. */
export const HqWorkVerdict = Schema.Struct({
  key: Schema.String,
  title: Schema.String,
  state: Schema.Union([HqWorkState, Schema.Literal("unknown")]),
  stands: Schema.NullOr(HqWorkKeyStands),
  ask: Schema.optionalKey(Schema.NullOr(HqWorkAsk)),
  mine: Schema.optionalKey(Schema.Boolean),
});
export type HqWorkVerdict = typeof HqWorkVerdict.Type;
