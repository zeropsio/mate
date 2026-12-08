/**
 * The open Mate's report as HQ relays it on that Mate's `attention` scope
 * (`HqAttentionScopeValue`): demanded only by a page of that one Mate, never for the menu, which
 * reads each Mate's summary from navigation (`hqMate`). HQ's answer to the demand is what the page
 * reads: the report, or HQ's refusal to relay this Mate to the reader (a Chief of another person).
 *
 * @module data/families/hqMateReport
 */
import { HQ_ATTENTION_HEALTH_KEY, HqAttentionScopeValue } from "@t3tools/shared/hqStream";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqMateReport: HqAttentionScopeValue;
  }
}

const decodeReport = Schema.decodeUnknownOption(HqAttentionScopeValue);

export const hqMateReportFamily: FamilySpec<"hqMateReport"> = {
  family: "hqMateReport",
  authority: "hq",
  scope: { source: "hq", suffix: "hq-mate-report", leaving: "removed", demand: "detail" },
  hq: {
    scope: "attention",
    idOf: (key) => (key === HQ_ATTENTION_HEALTH_KEY ? null : key),
    keyOf: (id) => id,
    decode: (raw) => Option.getOrNull(decodeReport(raw)),
    wireScope: (projectId) => ({ kind: "attention", projectId, health: "apart" }),
  },
};

/** One Mate's attention scope under the organization's HQ link. */
export const hqMateReportScope = (orgId: string, projectId: string): ScopeKey =>
  scopeOf(hqMateReportFamily, orgId, projectId);
