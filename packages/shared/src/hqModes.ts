import * as Schema from "effect/Schema";

export const HqDraftModeValue = Schema.Literals([
  "step-by-step",
  "accept-and-merge",
  "changes-by-themselves",
  "straight-to-main",
  "one-draft",
]);
export type HqDraftModeValue = typeof HqDraftModeValue.Type;

export const HqDraftMode = Schema.Struct({
  value: HqDraftModeValue,
  choices: Schema.Array(
    Schema.Struct({
      mode: HqDraftModeValue,
      may: Schema.Boolean,
      reason: Schema.optionalKey(Schema.Literals(["not-merger", "automatic-off"])),
    }),
  ),
  waiting: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  hint: Schema.Boolean,
});
export type HqDraftMode = typeof HqDraftMode.Type;

export const HqAutomaticStepsValue = Schema.Literals(["allowed", "off"]);
export type HqAutomaticStepsValue = typeof HqAutomaticStepsValue.Type;

export const HqAutomaticSteps = Schema.Struct({
  value: HqAutomaticStepsValue,
  setBy: Schema.optionalKey(Schema.String),
  setAt: Schema.optionalKey(Schema.String),
  may: Schema.Boolean,
});
export type HqAutomaticSteps = typeof HqAutomaticSteps.Type;

export const HqNewWorkStartValue = Schema.Literals(["ask", "newest", "main"]);
export type HqNewWorkStartValue = typeof HqNewWorkStartValue.Type;

export const HqNewWorkStart = Schema.Struct({ value: HqNewWorkStartValue });
export type HqNewWorkStart = typeof HqNewWorkStart.Type;

/** HQ's settings for this reader and application. */
export const HqApplicationModes = Schema.Struct({
  draftMode: Schema.optionalKey(HqDraftMode),
  automaticSteps: Schema.optionalKey(HqAutomaticSteps),
  newWorkStart: Schema.optionalKey(HqNewWorkStart),
});
export type HqApplicationModes = typeof HqApplicationModes.Type;

export const HqDraftModeAnswer = Schema.Struct({ draftMode: HqDraftMode });
export const HqAutomaticStepsAnswer = Schema.Struct({ automaticSteps: HqAutomaticSteps });
export const HqNewWorkStartAnswer = Schema.Struct({ newWorkStart: HqNewWorkStart });
