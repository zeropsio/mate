/**
 * How much waits for the person in each of their other organizations, as HQ's `other-waits` scope of
 * the shown one says it (mate-hq spec/live.md). HQ pushes no change of it: the menu asks again as the
 * person comes back to it.
 *
 * @module data/families/hqOtherWaits
 */
import { HqOtherWaits } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { organizationRecords, scopeOf, type FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqOtherWaits: HqOtherWaits;
  }
}

export const hqOtherWaitsFamily: FamilySpec<"hqOtherWaits"> = {
  family: "hqOtherWaits",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "hq-other-waits",
    leaving: "removed",
    demand: "detail",
    // The menu's tree is replaced while it loads, and draws the counts again.
    released: "kept",
  },
  hq: organizationRecords("other-waits", "waits-in:", Schema.decodeUnknownOption(HqOtherWaits)),
};

/** The organization shown is the scope's one owner. */
export const hqOtherWaitsScope = (orgId: string): ScopeKey =>
  scopeOf(hqOtherWaitsFamily, orgId, orgId);

export const otherWaitsDemand = (orgId: string) =>
  ({ family: "hqOtherWaits", ownerId: orgId }) as const;
