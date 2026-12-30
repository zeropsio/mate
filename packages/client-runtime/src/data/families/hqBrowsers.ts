import type { HqBrowsers } from "@t3tools/shared/hqBrowsers";
import type { BrowserStanding } from "../../zerops/hq/browserStanding.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqBrowsers: {
      readonly list: HqBrowsers;
      readonly standing: Pick<BrowserStanding, "id" | "known"> | null;
    };
  }
}
export const hqBrowsersFamily: FamilySpec<"hqBrowsers"> = {
  family: "hqBrowsers",
  authority: "hq",
  scope: { source: "hq", suffix: "browsers", leaving: "removed", demand: "detail", mode: "once" },
};
export const browsersScope = (orgId: string) => scopeOf(hqBrowsersFamily, orgId, orgId);
