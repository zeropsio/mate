/**
 * A Stage's own source, rule and selection, as HQ carries them on each Zerops Stage of an
 * application's environments (mate-hq `spec/structure.md` Stage, `spec/follow.md` level
 * `environment`): an application holds any number of Stages, each its own Zerops project, each
 * building from `main` or from a branch people push to, by its own After merge rule.
 *
 * @module hqStage
 */
import * as Schema from "effect/Schema";

import { HqFollowSetting, type HqFollowValue } from "./hqFollow.ts";
import { added } from "./hqProblems.ts";
import { ReleaseVaultGap } from "./hqRelease.ts";

/** What a Stage builds from: `main`, or a branch people push to. */
export const HqStageSource = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("main") }),
  Schema.Struct({ kind: Schema.Literal("branch"), branch: Schema.String }),
]);
export type HqStageSource = typeof HqStageSource.Type;

/**
 * What a Stage runs of one repository: the commit HQ chose for it, why and by whom, and its
 * source's head, which it is behind while the two differ.
 */
export const HqStageSelection = Schema.Struct({
  repo: Schema.String,
  sha: Schema.String,
  /** `merge`, `push`, `update`, `source`, `follow`, `added`, `migrated`; read as said, never decided on. */
  cause: Schema.String,
  /** The person who chose it, `null` where HQ did by the rule. */
  by: Schema.NullOr(Schema.String),
  /** When, ISO 8601; `null` where HQ does not know. */
  at: Schema.NullOr(Schema.String),
  /** The source's head; `null` while the source has no commit there. */
  sourceSha: Schema.optional(Schema.NullOr(Schema.String)),
  behind: Schema.Boolean,
});
export type HqStageSelection = typeof HqStageSelection.Type;

/** A Stage's After merge as navigation carries it: the value in force and whether the reader may set it. */
export const HqStageFollow = Schema.Struct({
  /** `every-push`, `manual`; a value HQ adds later is said as HQ names it. */
  afterMerge: Schema.String,
  /** `["set"]` for a reader who may write it (its source too). */
  may: Schema.Array(Schema.String),
});
export type HqStageFollow = typeof HqStageFollow.Type;

/** A Stage's After merge read at its own level (`GET/PUT /api/apps/:appId/environments/:name/follow`). */
export const HqStageRule = Schema.Struct({
  afterMerge: HqFollowSetting,
  may: Schema.Array(Schema.String),
});
export type HqStageRule = typeof HqStageRule.Type;

export const HqStage = Schema.Struct({
  source: HqStageSource,
  follow: HqStageFollow,
  selection: Schema.Array(HqStageSelection),
  /** `["update"]` while a repository is behind and the reader may Update it. */
  may: Schema.Array(Schema.String),
  /** The values its services read that its vault lacks; absent from an HQ that does not say. */
  missing: Schema.optionalKey(Schema.Array(ReleaseVaultGap)),
  /**
   * The half merged change an Update would be refused on; `null` where none holds it, absent from an
   * HQ that does not say. A change merged on GitHub whose open setup part adds what the Stage lacks
   * is named only by the refused press.
   */
  held: added(Schema.NullOr(Schema.Struct({ change: Schema.Number }))),
});
export type HqStage = typeof HqStage.Type;

/** The branch a Stage builds from, by name. */
export const stageSourceName = (source: HqStageSource): string =>
  source.kind === "main" ? "main" : source.branch;

/** A Stage's After merge rule as its row says it: "every push", "manually". */
export function stageRuleSaid(value: HqFollowValue | string): string {
  if (value === "every-push" || value === "follow-main") return "every push";
  if (value === "manual") return "manually";
  return value.replaceAll("-", " ");
}

/** What a Stage builds and when, as its row says it: "release · manually". */
export const stageFollowWords = (stage: HqStage): string =>
  `${stageSourceName(stage.source)} · ${stageRuleSaid(stage.follow.afterMerge)}`;
