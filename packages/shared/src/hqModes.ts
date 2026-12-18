import * as Schema from "effect/Schema";

export const HqNewWorkStartValue = Schema.Literals(["ask", "newest", "main"]);
export type HqNewWorkStartValue = typeof HqNewWorkStartValue.Type;

export const HqNewWorkStart = Schema.Struct({ value: HqNewWorkStartValue });
export type HqNewWorkStart = typeof HqNewWorkStart.Type;

/** Whether a person's Drop also deletes the change's GitHub branch; off keeps it. */
export const HqDropDeletesBranch = Schema.Struct({
  value: Schema.Boolean,
  setBy: Schema.optionalKey(Schema.String),
  setAt: Schema.optionalKey(Schema.String),
  may: Schema.Boolean,
});
export type HqDropDeletesBranch = typeof HqDropDeletesBranch.Type;

/**
 * Whether an accepted change's Preview is built again by itself when main moves; off, it shows
 * Behind main until a person updates it. Off by default.
 */
export const HqPreviewsFollowMain = HqDropDeletesBranch;
export type HqPreviewsFollowMain = typeof HqPreviewsFollowMain.Type;

/** HQ's settings for this reader and application. */
export const HqApplicationModes = Schema.Struct({
  newWorkStart: Schema.optionalKey(HqNewWorkStart),
  dropDeletesBranch: Schema.optionalKey(HqDropDeletesBranch),
  previewsFollowMain: Schema.optionalKey(HqPreviewsFollowMain),
});
export type HqApplicationModes = typeof HqApplicationModes.Type;

export const HqNewWorkStartAnswer = Schema.Struct({ newWorkStart: HqNewWorkStart });
export const HqDropDeletesBranchAnswer = Schema.Struct({ dropDeletesBranch: HqDropDeletesBranch });
export const HqPreviewsFollowMainAnswer = Schema.Struct({
  previewsFollowMain: HqPreviewsFollowMain,
});
