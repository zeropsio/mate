import { HqOpenBrowser } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { organizationRecords, scopeOf, type FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqOpenBrowsers: HqOpenBrowser;
  }
}

const records = organizationRecords(
  "other-waits",
  "open-browser:",
  Schema.decodeUnknownOption(HqOpenBrowser),
);

export const hqOpenBrowsersFamily: FamilySpec<"hqOpenBrowsers"> = {
  family: "hqOpenBrowsers",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "hq-open-browsers",
    leaving: "removed",
    demand: "detail",
    released: "kept",
  },
  hq: { scope: records.scope, idOf: records.idOf, keyOf: records.keyOf, decode: records.decode },
};

export const hqOpenBrowsersScope = (orgId: string): ScopeKey =>
  scopeOf(hqOpenBrowsersFamily, orgId, orgId);
