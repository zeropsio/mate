/** The person's computers connected to a Mate, one slot per Mate: their state, files and open windows. */
import type { ComputersView } from "../../zerops/computers.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly personComputers: ComputersView;
  }
}
export const personComputersFamily: FamilySpec<"personComputers"> = {
  family: "personComputers",
  authority: "mate",
  scope: {
    source: "mate",
    suffix: "computers",
    leaving: "removed",
    demand: "detail",
    mode: "realtime",
  },
};
export const personComputersScope = (environmentId: string) =>
  scopeOf(personComputersFamily, `computers-${environmentId}`);
/** The slot a call reads a Mate's computers in, in words alone, beside the page's with its windows. */
export const personComputersInWords = (environmentId: string): string => `${environmentId}/words`;
export const personComputersId = (environmentId: string): string => JSON.stringify([environmentId]);
