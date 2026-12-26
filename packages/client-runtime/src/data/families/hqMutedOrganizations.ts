/**
 * The organizations the person muted, as HQ's `other-waits` scope of the shown one says them beside
 * the numbers (mate-hq spec/live.md): it rides the scope `hqOtherWaits` asks for.
 *
 * @module data/families/hqMutedOrganizations
 */
import { HqMutedOrganization } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { organizationRecords, scopeOf, type FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqMutedOrganizations: HqMutedOrganization;
  }
}

const records = organizationRecords(
  "other-waits",
  "muted-in:",
  Schema.decodeUnknownOption(HqMutedOrganization),
);

export const hqMutedOrganizationsFamily: FamilySpec<"hqMutedOrganizations"> = {
  family: "hqMutedOrganizations",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "hq-muted-organizations",
    leaving: "removed",
    demand: "detail",
    released: "kept",
  },
  hq: { scope: records.scope, idOf: records.idOf, keyOf: records.keyOf, decode: records.decode },
};

export const hqMutedOrganizationsScope = (orgId: string): ScopeKey =>
  scopeOf(hqMutedOrganizationsFamily, orgId, orgId);
