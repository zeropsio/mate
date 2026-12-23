/**
 * The states of the Mates' computers as HQ's `mate-computers` scope says them (mate-hq
 * spec/live.md). HQ reads them from Zerops when asked and pushes no change: `data/mateComputers.ts`
 * asks again.
 *
 * @module data/families/hqMateComputers
 */
import { HqMateComputer } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { organizationRecords, scopeOf, type FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqMateComputers: HqMateComputer;
  }
}

export const hqMateComputersFamily: FamilySpec<"hqMateComputers"> = {
  family: "hqMateComputers",
  authority: "hq",
  scope: { source: "hq", suffix: "hq-mate-computers", leaving: "removed", demand: "detail" },
  hq: organizationRecords(
    "mate-computers",
    "computer:",
    Schema.decodeUnknownOption(HqMateComputer),
  ),
};

/** The organization is the scope's one owner. */
export const hqMateComputersScope = (orgId: string): ScopeKey =>
  scopeOf(hqMateComputersFamily, orgId, orgId);

export const mateComputersDemand = (orgId: string) =>
  ({ family: "hqMateComputers", ownerId: orgId }) as const;
