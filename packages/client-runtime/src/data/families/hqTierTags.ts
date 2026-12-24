/**
 * The organization's tier tags as the settings read them (`@t3tools/shared/hqTierTags`), read while a
 * screen demands them, and this account's latest write of them, by its request.
 */
import type { HqTierTags } from "@t3tools/shared/hqTierTags";
import type { LinkKey, ScopeKey } from "../model.ts";
import type { FamilySpec } from "./spec.ts";

export interface TierTagsKey {
  readonly orgId: string;
}
export const tierTagsId = (key: TierTagsKey): string => JSON.stringify([key.orgId]);
export const tierTagsScope = (key: TierTagsKey): ScopeKey =>
  `hq:${key.orgId}:tier-tags:${tierTagsId(key)}`;
/** The link the setting is read on: its fault is the read's own. */
export const tierTagsLink = (key: TierTagsKey): LinkKey =>
  `hq:tier-tags-${encodeURIComponent(tierTagsId(key))}`;
export const tierTagsRequestScope = (key: TierTagsKey): ScopeKey =>
  `hq:${key.orgId}:tier-tags-request:${tierTagsId(key)}`;

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqTierTags: HqTierTags;
    /** This account's latest write of the tier tags: where it stands is its operation's record. */
    readonly hqTierTagsRequest: { readonly requestId: string };
  }
}

export const hqTierTagsFamily: FamilySpec<"hqTierTags"> = {
  family: "hqTierTags",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "tier-tags",
    leaving: "removed",
    demand: "detail",
    mode: "once",
    // Kept through a release: How Mates work shown again draws the tags while it asks again.
    released: "kept",
  },
};

export const hqTierTagsRequestFamily: FamilySpec<"hqTierTagsRequest"> = {
  family: "hqTierTagsRequest",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "tier-tags-request",
    leaving: "removed",
    demand: "detail",
    mode: "once",
  },
};
