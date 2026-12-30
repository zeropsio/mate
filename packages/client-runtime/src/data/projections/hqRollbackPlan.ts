/** A rollback's plan as its sheet reads it: HQ's answer, or that it is on its way or couldn't be read. */
import type { RollbackPlan } from "@t3tools/shared/hqRelease";
import {
  rollbackPlanId,
  rollbackPlanLink,
  rollbackPlanScope,
  type RollbackPlanKey,
} from "../families/hqRollbackPlan.ts";
import type { Projection } from "../store.ts";
import type { StreamFault } from "../streamMachine.ts";
import { sameValue } from "./equal.ts";

export type RollbackPlanRead =
  | { readonly state: "reading" }
  | { readonly state: "failed"; readonly fault?: Pick<StreamFault, "reason" | "problems"> }
  | { readonly state: "known"; readonly plan: RollbackPlan };

export const rollbackPlan: Projection<RollbackPlanKey, RollbackPlanRead> = {
  name: "rollbackPlan",
  keyOf: rollbackPlanId,
  derive: (read, key) => {
    const fact = read.fact("hqRollbackPlan", rollbackPlanId(key));
    const scope = read.stream(rollbackPlanScope(key));
    const fault = read.fault(rollbackPlanLink(key)) ?? scope.fault;
    if (fault === null && fact.kind === "known" && scope.phase === "live")
      return { state: "known", plan: fact.value };
    if (fault !== null) return { state: "failed", fault };
    return { state: fact.kind === "withheld" ? "failed" : "reading" };
  },
  equals: sameValue,
};
