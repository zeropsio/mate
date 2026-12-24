/**
 * A level's follow settings as HQ answers them (`@t3tools/shared/hqFollow`), read while a screen
 * demands them, and this account's latest write of them, by its request.
 */
import type { HqFollow, HqFollowLevel } from "@t3tools/shared/hqFollow";
import type { LinkKey, ScopeKey } from "../model.ts";
import type { FamilySpec } from "./spec.ts";

export type FollowKey = { readonly orgId: string } & HqFollowLevel;

export const followId = (key: FollowKey): string =>
  JSON.stringify([
    key.orgId,
    key.level,
    key.level === "application" ? key.appId : key.level === "mate" ? key.projectId : null,
  ]);
export const followScope = (key: FollowKey): ScopeKey => `hq:${key.orgId}:follow:${followId(key)}`;
/** The link the level is read on: its fault is the read's own. */
export const followLink = (key: FollowKey): LinkKey =>
  `hq:follow-${encodeURIComponent(followId(key))}`;
export const followRequestScope = (key: FollowKey): ScopeKey =>
  `hq:${key.orgId}:follow-request:${followId(key)}`;

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqFollow: HqFollow;
    /** This account's latest write at a level: where it stands is its operation's record. */
    readonly hqFollowRequest: { readonly requestId: string };
  }
}

export const hqFollowFamily: FamilySpec<"hqFollow"> = {
  family: "hqFollow",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "follow",
    leaving: "removed",
    demand: "detail",
    mode: "once",
    // Kept through a release: a page shown again draws the rules HQ said while it asks again.
    released: "kept",
  },
};

export const hqFollowRequestFamily: FamilySpec<"hqFollowRequest"> = {
  family: "hqFollowRequest",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "follow-request",
    leaving: "removed",
    demand: "detail",
    mode: "once",
  },
};
