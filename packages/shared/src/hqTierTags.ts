/**
 * An organization's tier tags, HQ's own setting (`GET` and `PUT /api/org/tier-tags`, mate-hq
 * `internal/structure/tier_tags.go`): while `auto` is on, a stage or a production HQ creates carries
 * its tier's word as a Zerops project tag beside `mate`, written only inside that create. HQ never
 * reads a project's tags and retags no existing project, so a tag a person removes in Zerops stays
 * removed and a changed word renames no tag already written. Any active member reads it; an Owner or
 * Admin keeps it (`not_structure_writer` otherwise). HQ trims each word, takes 1 to 50 characters,
 * never `mate` or `chief` (`tag_reserved`) and two different words (`tags_same`).
 *
 * @module hqTierTags
 */
import * as Schema from "effect/Schema";

export const HqTierTags = Schema.Struct({
  auto: Schema.Boolean,
  stage: Schema.String,
  production: Schema.String,
  /** When and by whom it was last kept; `null` while the organization has HQ's defaults. */
  setAt: Schema.NullOr(Schema.String),
  setBy: Schema.NullOr(Schema.String),
});
export type HqTierTags = typeof HqTierTags.Type;

/** `PUT /api/org/tier-tags`: every member is required. */
export interface HqTierTagsRequest {
  readonly auto: boolean;
  readonly stage: string;
  readonly production: string;
}
