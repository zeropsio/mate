/**
 * What rebuilds by itself after Accept and after a merge to `main`, HQ's follow settings (`GET` and
 * `PUT /api/follow`, `/api/apps/:id/follow`, `/api/mates/:projectId/follow`, mate-hq
 * `spec/follow.md`): two settings, each set at the organization, a project (HQ's application) and a
 * Mate, the nearest level holding a value over the one above it, the organization's over HQ's default.
 *
 * @module hqFollow
 */
import * as Schema from "effect/Schema";

/** The values of both settings, each setting's default first (`choices` says which a write may pick). */
export const HqFollowValue = Schema.Literals([
  "build-once",
  "follow-main",
  "every-push",
  // After merge: the Mate's merged app takes its own Mate's merges, and waits for Update on the
  // rest of main's moves (`zeropsio/mate-hq:spec/follow.md`). A Zerops Stage holds none of it.
  "own-merges",
  "manual",
]);
export type HqFollowValue = typeof HqFollowValue.Type;

/** What each value is called where a person picks it and where Activity says it was picked. */
export const FOLLOW_VALUE_WORDS: { readonly [V in HqFollowValue]: string } = {
  "build-once": "Check once",
  "follow-main": "Check after every merge",
  "every-push": "Every merge",
  "own-merges": "Only its own merges",
  manual: "Only by hand",
};

/** Where a value comes from: a level holding one, or HQ's default. */
export const HqFollowFrom = Schema.Literals([
  "default",
  "organisation",
  "application",
  "mate",
  "environment",
]);
export type HqFollowFrom = typeof HqFollowFrom.Type;

export const HqFollowSetting = Schema.Struct({
  /** This level's own value, `null` for "as the level above". */
  set: Schema.NullOr(HqFollowValue),
  /** The value that holds here, and the level it comes from. */
  value: HqFollowValue,
  from: HqFollowFrom,
  /** Who set it there and when (UTC), `null` for the default. */
  setBy: Schema.NullOr(Schema.String),
  setAt: Schema.NullOr(Schema.String),
  choices: Schema.Array(HqFollowValue),
});
export type HqFollowSetting = typeof HqFollowSetting.Type;

export const HqFollow = Schema.Struct({
  afterAccept: HqFollowSetting,
  afterMerge: HqFollowSetting,
  /** `["set"]` for a reader who may write this level. */
  may: Schema.Array(Schema.String),
});
export type HqFollow = typeof HqFollow.Type;

export type HqFollowSettingName = "afterAccept" | "afterMerge";

/** A level's holder: the organization, a project (HQ's application) or a Mate's project. */
export type HqFollowLevel =
  | { readonly level: "organisation" }
  | { readonly level: "application"; readonly appId: string }
  | { readonly level: "mate"; readonly projectId: string };

/** `PUT` of a level: one setting and a value of its choices, `null` for "as the level above". */
export interface HqFollowRequest {
  readonly setting: HqFollowSettingName;
  readonly value: HqFollowValue | null;
}

/** The level's route. */
export function followPath(level: HqFollowLevel): string {
  switch (level.level) {
    case "organisation":
      return "/api/follow";
    case "application":
      return `/api/apps/${encodeURIComponent(level.appId)}/follow`;
    case "mate":
      return `/api/mates/${encodeURIComponent(level.projectId)}/follow`;
  }
}
