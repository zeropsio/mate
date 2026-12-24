/** A rollback's plan as its sheet reads it: HQ's answer, or that it is on its way or couldn't be read. */
import type { RollbackPlan } from "@t3tools/shared/hqRelease";
import {
  rollbackPlanId,
  rollbackPlanLink,
  rollbackPlanScope,
  type RollbackPlanKey,
} from "../families/hqRollbackPlan.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

export type RollbackPlanRead =
  | { readonly state: "reading" | "failed" }
  | { readonly state: "known"; readonly plan: RollbackPlan };

export const rollbackPlan: Projection<RollbackPlanKey, RollbackPlanRead> = {
  name: "rollbackPlan",
  keyOf: rollbackPlanId,
  derive: (read, key) => {
    const fact = read.fact("hqRollbackPlan", rollbackPlanId(key));
    if (fact.kind === "known") return { state: "known", plan: fact.value };
    const fault = read.fault(rollbackPlanLink(key)) ?? read.stream(rollbackPlanScope(key)).fault;
    return { state: fact.kind === "withheld" || fault !== null ? "failed" : "reading" };
  },
  equals: sameValue,
};
