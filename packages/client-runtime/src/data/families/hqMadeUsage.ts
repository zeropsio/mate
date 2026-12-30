/**
 * A month of an organization's pictures and videos as far as the viewer may know them (mate-hq `spec/media.md`),
 * read while Usage › Pictures and videos demands it.
 */
import type { HqMadeUsage } from "@t3tools/shared/hqMade";
import type { LinkKey, ScopeKey } from "../model.ts";
import type { FamilySpec } from "./spec.ts";

export interface MadeUsageKey {
  readonly orgId: string;
  /** `YYYY-MM`, UTC. */
  readonly month: string;
}
export const madeUsageId = (key: MadeUsageKey): string => JSON.stringify([key.orgId, key.month]);
export const madeUsageScope = (key: MadeUsageKey): ScopeKey =>
  `hq:${key.orgId}:made-usage:${madeUsageId(key)}`;
/** The link the month is read on: its fault is the read's own. */
export const madeUsageLink = (key: MadeUsageKey): LinkKey =>
  `hq:made-usage-${encodeURIComponent(madeUsageId(key))}`;

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqMadeUsage: HqMadeUsage;
  }
}

export const hqMadeUsageFamily: FamilySpec<"hqMadeUsage"> = {
  family: "hqMadeUsage",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "made-usage",
    leaving: "removed",
    demand: "detail",
    mode: "once",
    // Kept through a release: the page shown again draws the month while it asks again.
    released: "kept",
  },
};
