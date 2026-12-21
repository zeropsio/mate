/** The Mate's answer of which colleagues' Mates it may name with `@`; held only in account memory. */
import { WS_METHODS } from "@t3tools/contracts";
import type { EnvironmentRpcSuccess } from "../../rpc/client.ts";
import type { FamilySpec } from "./spec.ts";
declare module "../model.ts" {
  interface FamilyValues {
    readonly mateMatePeers: EnvironmentRpcSuccess<typeof WS_METHODS.zeropsMatePeers>;
  }
}
export const mateMatePeersFamily: FamilySpec<"mateMatePeers"> = {
  family: "mateMatePeers",
  authority: "mate",
  scope: {
    source: "mate",
    suffix: "workspace-matePeers",
    leaving: "removed",
    demand: "detail",
    mode: "once",
  },
};
