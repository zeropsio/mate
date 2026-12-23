/** The Mate's answer to whether a page of another site lets a design's canvas frame it; held only in account memory. */
import { WS_METHODS } from "@t3tools/contracts";
import type { EnvironmentRpcSuccess } from "../../rpc/client.ts";
import type { FamilySpec } from "./spec.ts";
declare module "../model.ts" {
  interface FamilyValues {
    readonly matePageFraming: EnvironmentRpcSuccess<typeof WS_METHODS.designsPageFraming>;
  }
}
export const matePageFramingFamily: FamilySpec<"matePageFraming"> = {
  family: "matePageFraming",
  authority: "mate",
  scope: {
    source: "mate",
    suffix: "workspace-pageFraming",
    leaving: "removed",
    demand: "detail",
    mode: "once",
  },
};
