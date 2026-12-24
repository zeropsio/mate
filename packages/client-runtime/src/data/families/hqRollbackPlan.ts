/**
 * What going back to a release does to production besides its deploys (`@t3tools/shared/hqRelease`,
 * `RollbackPlan`), read while a screen offers that rollback.
 */
import type { RollbackPlan } from "@t3tools/shared/hqRelease";
import type { LinkKey, ScopeKey } from "../model.ts";
import type { FamilySpec } from "./spec.ts";

export interface RollbackPlanKey {
  readonly orgId: string;
  readonly appId: string;
  readonly tag: string;
  /** The release production runs as it is asked: the plan is read again once that is another. */
  readonly live?: string | undefined;
}
export const rollbackPlanId = (key: RollbackPlanKey): string =>
  JSON.stringify([key.orgId, key.appId, key.tag, key.live]);
export const rollbackPlanScope = (key: RollbackPlanKey): ScopeKey =>
  `hq:${key.orgId}:rollback-plan:${rollbackPlanId(key)}`;
/** The link the plan is read on: its fault is the read's own. */
export const rollbackPlanLink = (key: RollbackPlanKey): LinkKey =>
  `hq:rollback-plan-${encodeURIComponent(rollbackPlanId(key))}`;

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqRollbackPlan: RollbackPlan;
  }
}

export const hqRollbackPlanFamily: FamilySpec<"hqRollbackPlan"> = {
  family: "hqRollbackPlan",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "rollback-plan",
    leaving: "removed",
    demand: "detail",
    mode: "once",
  },
};
