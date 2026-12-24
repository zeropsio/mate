/** A page as a Mate's own browser read it for a change's review on the canvas; held only in account memory. */
import { WS_METHODS } from "@t3tools/contracts";
import type { EnvironmentRpcSuccess } from "../../rpc/client.ts";
import type { FamilySpec } from "./spec.ts";
declare module "../model.ts" {
  interface FamilyValues {
    readonly matePageRead: EnvironmentRpcSuccess<typeof WS_METHODS.designsReadPage>;
  }
}
export const matePageReadFamily: FamilySpec<"matePageRead"> = {
  family: "matePageRead",
  authority: "mate",
  scope: {
    source: "mate",
    suffix: "workspace-pageRead",
    leaving: "removed",
    demand: "detail",
    mode: "once",
  },
};
