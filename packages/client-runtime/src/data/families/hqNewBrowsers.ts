import { HqNewBrowser } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { organizationRecords, scopeOf, type FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqNewBrowsers: HqNewBrowser;
  }
}

const records = organizationRecords(
  "other-waits",
  "new-browser:",
  Schema.decodeUnknownOption(HqNewBrowser),
);

export const hqNewBrowsersFamily: FamilySpec<"hqNewBrowsers"> = {
  family: "hqNewBrowsers",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "hq-new-browsers",
    leaving: "removed",
    demand: "detail",
    released: "kept",
  },
  hq: { scope: records.scope, idOf: records.idOf, keyOf: records.keyOf, decode: records.decode },
};

export const hqNewBrowsersScope = (orgId: string): ScopeKey =>
  scopeOf(hqNewBrowsersFamily, orgId, orgId);
