/** The Mate's answer to whether one of its pages lets the pane frame it; held only in account memory. */
import { WS_METHODS } from "@t3tools/contracts";
import type { EnvironmentRpcSuccess } from "../../rpc/client.ts";
import type { FamilySpec } from "./spec.ts";
declare module "../model.ts" {
  interface FamilyValues {
    readonly mateFrameCheck: EnvironmentRpcSuccess<typeof WS_METHODS.zeropsFrameCheck>;
  }
}
export const mateFrameCheckFamily: FamilySpec<"mateFrameCheck"> = {
  family: "mateFrameCheck",
  authority: "mate",
  scope: {
    source: "mate",
    suffix: "workspace-frameCheck",
    leaving: "removed",
    demand: "detail",
    mode: "once",
  },
};
